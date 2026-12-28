import { execFileSync } from 'node:child_process'
import { appendFile, readFile } from 'node:fs/promises'

import { sha256, verifyReleaseAssets } from './lib/release-assets.mjs'

if (
  process.env.GITHUB_ACTIONS !== 'true' ||
  process.env.GITHUB_REF !== 'refs/heads/main'
) {
  throw new Error('Release publication must run in GitHub Actions from main.')
}

const pkg = JSON.parse(await readFile('packages/way/package.json', 'utf8'))

if (!/^\d+\.\d+\.\d+$/u.test(pkg.version))
  throw new Error('Release version must be stable semver.')

const run = (command, args) => execFileSync(command, args, { encoding: 'utf8' }).trim()
const commit = run('git', ['rev-parse', 'HEAD'])

if (commit !== process.env.GITHUB_SHA)
  throw new Error('Checkout does not match the workflow commit.')

const installer = `santi020k-way-${pkg.version}.tgz`
let verifiedInstaller
const tag = `v${pkg.version}`

const refs = run('git', [
  'ls-remote',
  '--tags',
  'origin',
  `refs/tags/${tag}`,
  `refs/tags/${tag}^{}`
])

if (refs) {
  const resolved = run('git', ['rev-parse', `${tag}^{commit}`])

  if (resolved !== commit)
    throw new Error('This version already belongs to a different commit.')
}

const existing = await fetch(
  `https://api.github.com/repos/${process.env.GITHUB_REPOSITORY}/releases/tags/${tag}`, {
    headers: {
      Authorization: `Bearer ${process.env.GH_TOKEN}`,
      Accept: 'application/vnd.github+json'
    }
  }
)

if (existing.ok) {
  if (!refs) throw new Error('Existing release has no matching tag.')

  const release = await existing.json()

  const expected = [
    installer,
    `santi020k-way-codex-${pkg.version}.tgz`,
    `santi020k-way-claude-${pkg.version}.tgz`,
    'SHA256SUMS'
  ]

  if (
    !Array.isArray(release.assets) ||
    expected.some(
      name => !release.assets.some(asset => asset.name === name)
    )
  ) {
    throw new Error(
      'Existing release is incomplete. Inspect it and prepare an authorized recovery; no assets were replaced.'
    )
  }

  const loadAsset = async name => {
    const asset = release.assets.find(item => item.name === name)

    const response = await fetch(
      `https://api.github.com/repos/${process.env.GITHUB_REPOSITORY}/releases/assets/${asset.id}`, {
        headers: { Authorization: `Bearer ${process.env.GH_TOKEN}`, Accept: 'application/octet-stream' },
        signal: AbortSignal.timeout(30000)
      }
    )

    if (!response.ok) throw new Error(`Cannot download release asset ${name} (HTTP ${response.status}).`)

    const [remoteContent, localContent] = await Promise.all([
      response.arrayBuffer(),
      readFile(`dist/${name}`)
    ])

    return { name, remoteContent: Buffer.from(remoteContent), localContent }
  }

  const assets = await Promise.all(expected.map(loadAsset))
  const local = new Map(assets.map(({ name, localContent }) => [name, localContent]))
  const remote = new Map(assets.map(({ name, remoteContent }) => [name, remoteContent]))

  verifyReleaseAssets(release.assets, local, remote)
  verifiedInstaller = remote.get(installer)

  console.log('Matching GitHub release and archive payloads verified; no assets replaced.')
} else if (existing.status !== 404) {
  throw new Error(
    `Cannot verify GitHub release state (HTTP ${existing.status}).`
  )
}

if (existing.status === 404) {
  execFileSync(
    'gh', [
      'release',
      'create',
      tag,
      '--target',
      commit,
      '--title',
      `The santi020k Way ${tag}`,
      '--notes-file',
      'packages/way/CHANGELOG.md',
      `dist/${installer}`,
      `dist/santi020k-way-codex-${pkg.version}.tgz`,
      `dist/santi020k-way-claude-${pkg.version}.tgz`,
      'dist/SHA256SUMS'
    ], { stdio: 'inherit' }
  )
}

const publishedRefs = run('git', [
  'ls-remote',
  '--tags',
  'origin',
  `refs/tags/${tag}`,
  `refs/tags/${tag}^{}`
])

const tagLines = publishedRefs.split('\n')

const publishedTag =
  tagLines.find(line => line.endsWith('^{}')) ?? tagLines[0]

if (publishedTag?.split('\t')[0] !== commit)
  throw new Error('Post-release tag verification failed.')

console.log(`Verified immutable release ${tag} at ${commit}.`)

// On retries bind npm to the original bytes, even if tar metadata changed locally.
if (process.env.GITHUB_OUTPUT) {
  const bytes = verifiedInstaller ?? await readFile(`dist/${installer}`)

  await appendFile(process.env.GITHUB_OUTPUT, `installer=${sha256(bytes)}\n`)
}
