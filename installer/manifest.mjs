import { starters } from './starters.mjs'

export const manifestFile = '.way/manifest.json'
const digest = /^[0-9a-f]{64}$/u
const kinds = new Set(['skill', 'template', 'starter'])
const safePath = path => !/\p{Cc}|\p{Cf}/u.test(path) && !path.includes('\\') && path.split('/').every(part => part && part !== '.' && part !== '..' && !part.includes(':'))
export const isSkillPath = path => /^\.(?:agents|claude)\/skills\/[a-z0-9][a-z0-9-]*\/./u.test(path)

export const skillOf = path => {
  const [root, , skill] = path.split('/')

  return { host: root === '.agents' ? 'codex' : 'claude', skill }
}

const validEntry = (path, entry) => safePath(path)
  && typeof entry === 'object' && entry !== null
  && kinds.has(entry.kind) && typeof entry.sha256 === 'string' && digest.test(entry.sha256)
  && (entry.kind !== 'skill' || isSkillPath(path))
  && (entry.kind !== 'template' || ['AGENTS.md', 'CLAUDE.md'].includes(path))

// Both the doctor and installer must agree before trusting managed paths.
export const validateManifest = data => {
  const files = data?.files

  if (data?.schema !== 1 || typeof files !== 'object' || files === null || Array.isArray(files))
    throw new Error(`${manifestFile} has an unsupported schema. Upgrade with the newest @santi020k/way.`)

  for (const [path, entry] of Object.entries(files))
    if (!validEntry(path, entry)) throw new Error(`Invalid ${manifestFile} entry: ${path}`)

  if (data.package !== '@santi020k/way' || (data.starter !== undefined && (typeof data.starter !== 'string' || !Object.hasOwn(starters, data.starter))))
    throw new Error(`Invalid ${manifestFile} identity. Restore the original Way manifest.`)

  return Object.entries(files)
}
