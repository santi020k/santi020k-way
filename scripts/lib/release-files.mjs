import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

export const verifyPluginVersion = async (directory, host, version) => {
  for (const path of ['plugin.json', `.${host}-plugin/plugin.json`]) {
    const manifest = JSON.parse(await readFile(join(directory, path), 'utf8'))

    assert.equal(manifest?.name, 'santi020k-way', `Unexpected plugin identity in ${path}.`)

    assert.equal(manifest?.version, version, `Stale plugin version in ${path}; rebuild before packaging.`)
  }
}

export const releaseArchives = version => [
  ...['codex', 'claude'].map(host => ({
    host,
    name: `santi020k-way-${host}-${version}.tgz`,
    format: 'tgz',
    directory: `packages/plugin/dist/${host}`
  })),
  ...['codex', 'claude'].map(host => ({
    host,
    name: `santi020k-way-${host}-remote-${version}.zip`,
    format: 'zip',
    directory: `packages/plugin/dist/${host}-remote/santi020k-way`
  })),
  { name: `santi020k-way-${version}.tgz`, format: 'npm', directory: 'packages/way' }
]

export const releaseAssetNames = version => [...releaseArchives(version).map(archive => archive.name), 'SHA256SUMS']
