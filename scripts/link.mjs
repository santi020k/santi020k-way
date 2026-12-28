// Connects this checkout to the agents on this computer, so every tool reads the same rules.
// Run it again after moving the checkout. `--remove` undoes it. It never replaces a file it did not create.

import { execFileSync } from 'node:child_process'
import { lstatSync, mkdirSync, readdirSync, readlinkSync, rmSync, symlinkSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { updateGuards } from './lib/guard-install.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const home = homedir()
const remove = process.argv.includes('--remove')
const instructions = path.join(root, 'instructions/AGENTS.md')
const skill = path.join(root, 'skills/merge-into-release')
const alias = `!node "${path.join(skill, 'scripts/git-task.mjs')}"`

// Claude, Codex, Zed and Antigravity. Codex and Zed share ~/.agents/skills.
const skills = readdirSync(path.join(root, 'skills'), { withFileTypes: true })
  .filter(entry => entry.isDirectory() && !entry.name.startsWith('way-'))
  .map(entry => entry.name)

const hosts = ['.claude', '.agents', '.gemini/config']
const reviewers = readdirSync(path.join(root, 'agents')).filter(name => name.endsWith('.md'))

const links = [
  ['.claude/CLAUDE.md', instructions],
  ['.codex/AGENTS.md', instructions],
  ['.config/zed/AGENTS.md', instructions],
  ['.gemini/config/AGENTS.md', instructions],
  ...skills.flatMap(name => hosts.map(host => [`${host}/skills/${name}`, path.join(root, 'skills', name)])),
  ...reviewers.map(name => [`.claude/agents/${name}`, path.join(root, 'agents', name)])
]

const linkTarget = file => {
  try {
    return lstatSync(file).isSymbolicLink() ? readlinkSync(file) : ''
  } catch {
    // Nothing is linked at this path yet.
  }
}

const git = args => {
  try {
    return execFileSync('git', ['config', '--global', ...args], { encoding: 'utf8' }).trim()
  } catch {
    return ''
  }
}

const existing = git(['--get', 'alias.task'])

// The git task alias records the checkout that this script linked last, so a moved checkout stays ours.
const previous = /^!node "(.+)"$/u.exec(existing)?.[1]
const aliasSuffix = path.join('skills/merge-into-release/scripts/git-task.mjs')

const knownAlias = previous && path.isAbsolute(previous) && previous.endsWith(`${path.sep}${aliasSuffix}`)
const roots = knownAlias ? [root, previous.slice(0, -aliasSuffix.length)] : [root]

// Ours only when the link points at exactly this file in this checkout or the recorded one.
const isOurs = (file, current, target) => {
  if (!current) return false

  const resolved = path.resolve(path.dirname(file), current)
  const relative = path.relative(root, target)

  return roots.some(base => resolved === path.join(base, relative))
}

let refused = 0

for (const [name, target] of links) {
  const file = path.join(home, name)
  const current = linkTarget(file)
  const ours = isOurs(file, current, target)

  if (current !== undefined && !ours) {
    refused += 1

    console.error(`Skipped ~/${name}: something else is already there.`)
  } else if (remove) {
    if (ours) rmSync(file)

    console.log(`Removed ~/${name}`)
  } else {
    if (ours) rmSync(file)

    mkdirSync(path.dirname(file), { recursive: true })

    symlinkSync(target, file)

    console.log(`Linked ~/${name}`)
  }
}

if (existing && !knownAlias) {
  refused += 1

  console.error('Skipped the git task command: you already have another alias with that name.')
} else if (remove) {
  if (existing) git(['--unset', 'alias.task'])

  console.log('Removed git task')
} else {
  git(['alias.task', alias])

  console.log('Added git task')
}

if (!refused && process.argv.includes('--guards')) updateGuards(home, root, remove, roots.slice(1))

process.exitCode = refused > 0 ? 1 : 0
