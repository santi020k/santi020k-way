import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, realpath, rm, symlink, truncate, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buffer } from 'node:stream/consumers'
import { test } from 'node:test'

import { ZipFile } from 'yazl'

import { sha256, verifyReleaseAssets } from './release-assets.mjs'
import { releaseAssetNames, verifyPluginVersion } from './release-files.mjs'
import { createSubmissionArchive, zipPayload } from './submission-archives.mjs'

const fixture = async t => {
  const root = await mkdtemp(join(await realpath(tmpdir()), 'way-submission-'))

  t.after(() => rm(root, { recursive: true, force: true }))

  const plugin = join(root, 'santi020k-way')

  await mkdir(join(plugin, '.codex-plugin'), { recursive: true })

  await mkdir(join(plugin, 'skills/example'), { recursive: true })

  await writeFile(join(plugin, 'plugin.json'), '{"name":"santi020k-way","version":"1.0.0"}')

  await writeFile(join(plugin, '.codex-plugin/plugin.json'), '{"name":"santi020k-way","version":"1.0.0"}')

  await writeFile(join(plugin, 'skills/example/SKILL.md'), '# Example\n')

  return { root, plugin }
}

const rawZip = async entries => {
  const zip = new ZipFile()
  const result = buffer(zip.outputStream)

  zip.on('error', error => zip.outputStream.destroy(error))

  for (const [name, content = 'fixture', mode = 0o100644] of entries)
    zip.addBuffer(Buffer.from(content), name, { mode, compress: false })

  zip.end()

  return result
}

test('submission packaging includes one complete plugin root and stable metadata', async t => {
  const { root, plugin } = await fixture(t)

  await writeFile(join(root, 'marketplace.json'), 'not part of the plugin')

  const first = await createSubmissionArchive(plugin)
  const payload = await zipPayload(first)

  assert.deepEqual(payload.map(([name]) => name), [
    'santi020k-way/',
    'santi020k-way/.codex-plugin/',
    'santi020k-way/.codex-plugin/plugin.json',
    'santi020k-way/plugin.json',
    'santi020k-way/skills/',
    'santi020k-way/skills/example/',
    'santi020k-way/skills/example/SKILL.md'
  ].sort((left, right) => left.localeCompare(right)))

  assert.equal(payload.find(([name]) => name.endsWith('SKILL.md'))?.[2], sha256('# Example\n'))

  await utimes(join(plugin, 'plugin.json'), new Date(), new Date())

  assert.deepEqual(await createSubmissionArchive(plugin), first)
})

test('release assets include both remote ZIP editions without replacing offline archives', () => {
  assert.deepEqual(releaseAssetNames('1.0.0'), [
    'santi020k-way-codex-1.0.0.tgz',
    'santi020k-way-claude-1.0.0.tgz',
    'santi020k-way-codex-remote-1.0.0.zip',
    'santi020k-way-claude-remote-1.0.0.zip',
    'santi020k-way-1.0.0.tgz',
    'SHA256SUMS'
  ])
})

test('plugin packaging requires matching portable and native manifest versions', async t => {
  const { plugin } = await fixture(t)

  await verifyPluginVersion(plugin, 'codex', '1.0.0')

  for (const path of ['plugin.json', '.codex-plugin/plugin.json']) {
    const file = join(plugin, path)
    const original = await readFile(file)

    await writeFile(file, '{"name":"santi020k-way","version":"0.9.0"}')

    await assert.rejects(() => verifyPluginVersion(plugin, 'codex', '1.0.0'), /Stale plugin version/u)

    await writeFile(file, '{"name":"different-plugin","version":"1.0.0"}')

    await assert.rejects(() => verifyPluginVersion(plugin, 'codex', '1.0.0'), /Unexpected plugin identity/u)

    await writeFile(file, original)
  }
})

test('ZIP publication compares file payloads even when remote checksums are internally valid', async t => {
  const { plugin } = await fixture(t)
  const fresh = await createSubmissionArchive(plugin)

  await writeFile(join(plugin, 'skills/example/SKILL.md'), '# Different source\n')

  const stale = await createSubmissionArchive(plugin)
  const name = 'plugin.zip'
  const local = new Map([[name, fresh]])

  for (const [content, matches] of [[fresh, true], [stale, false]]) {
    const remote = new Map([[name, content], ['SHA256SUMS', Buffer.from(`${sha256(content)}  ${name}\n`)]])
    const assets = [...remote].map(([name, bytes]) => ({ name, size: bytes.length }))

    if (matches) await assert.doesNotReject(() => verifyReleaseAssets(assets, local, remote))
    else await assert.rejects(() => verifyReleaseAssets(assets, local, remote), /payload differs/u)
  }
})

for (const [label, entries, diagnostic] of [
  ['duplicate names', [['santi020k-way/file'], ['santi020k-way/file']], /duplicate/u],
  ['case collisions', [['santi020k-way/File'], ['santi020k-way/file']], /colliding/u],
  ['Unicode collisions', [['santi020k-way/é'], ['santi020k-way/e\u0301']], /colliding/u],
  ['multiple roots', [['santi020k-way/file'], ['other/file']], /single plugin root/u],
  ['symlink members', [['santi020k-way/file', '/outside', 0o120777]], /regular files/u],
  ['privileged permissions', [['santi020k-way/file', 'fixture', 0o104644]], /normalized file permissions/u],
  ['writable permissions', [['santi020k-way/file', 'fixture', 0o100666]], /normalized file permissions/u],
  ['file/directory conflicts', [['santi020k-way/folder'], ['santi020k-way/folder/file']], /file\/directory conflict/u],
  ['control characters', [['santi020k-way/line\nfile']], /unsafe path/u]
]) {
  test(`ZIP validation rejects ${label}`, async () => {
    await assert.rejects(() => rawZip(entries).then(zipPayload), diagnostic)
  })
}

test('ZIP validation rejects truncated archives and corrupt member data', async () => {
  const archive = await rawZip([['santi020k-way/file', 'checked bytes']])

  await assert.rejects(() => zipPayload(archive.subarray(0, -10)))

  const offset = archive.indexOf('checked bytes')

  assert.ok(offset > 0)

  archive[offset] ^= 1

  await assert.rejects(() => zipPayload(archive), /CRC mismatch/u)
})

test('ZIP validation rejects inconsistent local headers before trusting central metadata', async () => {
  const original = await rawZip([['santi020k-way/file', 'checked bytes']])
  const changedName = Buffer.from(original)
  const offset = changedName.indexOf('santi020k-way/file')

  assert.ok(offset > 0)

  changedName[offset] = 'x'.charCodeAt(0)

  await assert.rejects(() => zipPayload(changedName), /local filename differs/u)

  const encryptedHeader = Buffer.from(original)

  encryptedHeader.writeUInt16LE(encryptedHeader.readUInt16LE(6) | 1, 6)

  await assert.rejects(() => zipPayload(encryptedHeader), /local flags differ/u)
})

test('submission packaging rejects symlinks, oversized files and missing manifests', async t => {
  const { root, plugin } = await fixture(t)
  const outside = join(root, 'outside')
  const path = join(plugin, 'linked')

  await writeFile(outside, 'unrelated content')

  await symlink(outside, path)

  await assert.rejects(() => createSubmissionArchive(plugin), /regular files/u)

  assert.equal(await readFile(outside, 'utf8'), 'unrelated content')

  await rm(path)

  await writeFile(path, '')

  await truncate(path, 100 * 1024 * 1024 + 1)

  await assert.rejects(() => createSubmissionArchive(plugin), /member exceeds/u)

  await rm(path)

  await rm(join(plugin, 'plugin.json'))

  await assert.rejects(() => createSubmissionArchive(plugin), /missing its plugin manifest/u)
})
