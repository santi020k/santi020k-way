import { createHash } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'

import { sha256 } from './release-assets.mjs'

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

  await verify(6)
}
