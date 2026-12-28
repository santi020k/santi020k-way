import { createHash } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'

import { sha256 } from './release-assets.mjs'

// npm reads a bare `dist/<name>` spec as a GitHub shorthand, so keep the path explicit.
export const installerArchive = version => `./dist/santi020k-way-${version}.tgz`

export const npmPublishArgs = archive => [
  'publish', archive, '--access', 'public', '--provenance', '--ignore-scripts',
  '--registry=https://registry.npmjs.org'
]

// The only authorized npm recovery: 0.3.0 was released on GitHub and the marketplace, but npm failed.
export const recovery = Object.freeze({
  version: '0.3.0',
  marketplaceCommit: '4a9b8a76f36490972dadebad911772f1a45796fd',
  commit: 'a8185f49cf56a3e9d944af71f921e23ed625bad3',
  installer: '755c0a9b027428f949a70a0f1c92a46ba2441754a29a95b67e8e3635c09038fe'
})

const peeled = refs => {
  const lines = refs.split('\n').filter(Boolean)

  return (lines.find(line => line.endsWith('^{}')) ?? lines[0])?.split('\t')[0]
}

// Verifies the already published tags without changing them and returns the pinned installer checksum.
export const verifyNpmRecovery = ({ version, checksum, git }) => {
  const { commit, installer } = recovery

  if (version !== recovery.version) throw new Error(`npm recovery is only authorized for ${recovery.version}.`)
  if (checksum && checksum !== installer) throw new Error('npm recovery must not use a newly published installer.')

  const tag = `refs/tags/v${version}`

  if (peeled(git(['ls-remote', '--tags', 'origin', tag, `${tag}^{}`])) !== commit)
    throw new Error(`v${version} is not published at the recovered commit.`)

  try {
    git(['merge-base', '--is-ancestor', commit, 'HEAD'])
  } catch {
    throw new Error('The recovered release commit is not part of this main revision.')
  }

  const marketplace = `refs/tags/marketplace-v${version}`

  if (peeled(git(['ls-remote', '--tags', 'origin', marketplace, `${marketplace}^{}`])) !== recovery.marketplaceCommit)
    throw new Error(`marketplace-v${version} is not published at the verified commit.`)

  return installer
}

export const publishInstaller = async ({ version, bytes, checksum, publish, request = fetch, wait = delay }) => {
  if (sha256(bytes) !== checksum) throw new Error('GitHub installer checksum mismatch.')

  const integrity = `sha512-${createHash('sha512').update(bytes).digest('base64')}`
  const inspect = async () => {
    const response = await request('https://registry.npmjs.org/@santi020k%2fway', {
      cache: 'no-store', signal: AbortSignal.timeout(15000)
    })

    if (response.status === 404) return false
    if (!response.ok) throw new Error(`npm registry returned HTTP ${response.status}.`)

    const metadata = await response.json()
    const existing = metadata.versions?.[version]
    const latest = metadata['dist-tags']?.latest

    if (metadata.name !== '@santi020k/way' || !metadata.versions)
      throw new Error('Invalid npm metadata.')

    if (existing) {
      if (existing.dist?.integrity !== integrity) throw new Error('Published npm bytes differ from the GitHub installer.')

      return true
    }

    // A prerelease of this version can be promoted to stable.
    const latestBase = latest?.split(/[+-]/u)[0]

    if (latest === version || latestBase?.localeCompare(version, 'en', { numeric: true }) > 0)
      throw new Error('Refusing to move npm latest backwards.')

    return false
  }

  if (await inspect()) return

  await publish()

  // A successful registry write can take a few seconds to become readable.
  const verify = async attempts => {
    if (await inspect()) return
    if (!attempts) throw new Error('Published installer is not visible in npm.')

    await wait(5000)
    await verify(attempts - 1)
  }

  await verify(48)
}
