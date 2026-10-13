import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { lstat, readdir, readFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { buffer } from 'node:stream/consumers'
import { crc32 } from 'node:zlib'

import { fromBufferPromise } from 'yauzl'
import { ZipFile } from 'yazl'

const rootName = 'santi020k-way'
const maximumArchiveBytes = 100_000_000
const maximumEntryBytes = 100 * 1024 * 1024
const maximumTotalBytes = 512 * 1024 * 1024
const maximumEntries = 5000
const hash = content => createHash('sha256').update(content).digest('hex')

const validatePath = name => {
  const parts = name.replace(/\/$/u, '').split('/')
  const control = [...name].some(character => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127)

  assert.ok(name === name.trim() && !name.includes('\\') && !control, 'ZIP entry has an unsafe path.')

  assert.ok(parts[0] === rootName && parts.length <= 20 &&
    (parts.length > 1 || name.endsWith('/')) &&
    parts.every(part => part && part !== '.' && part !== '..'), 'ZIP entry must stay inside its single plugin root.')

  return parts.join('/').normalize('NFKC').toLowerCase()
}

// Read members in memory; never extract a published archive onto the filesystem.
export const zipPayload = async archive => {
  assert.ok(archive.length <= maximumArchiveBytes, 'Submission ZIP exceeds the compressed size limit.')

  const zip = await fromBufferPromise(archive, { strictFileNames: true, validateEntrySizes: true })
  const paths = new Map()
  const entries = []
  let total = 0

  try {
    assert.ok(zip.entryCount > 0 && zip.entryCount <= maximumEntries, 'Submission ZIP has an invalid entry count.')

    for await (const entry of zip.eachEntry()) {
      const name = entry.fileName
      const normalized = validatePath(name)
      const directory = name.endsWith('/')
      const mode = entry.externalFileAttributes >>> 16
      const type = mode & 0o170000

      assert.ok(!paths.has(normalized), 'Submission ZIP has duplicate or colliding paths.')

      assert.ok(type === 0 || type === (directory ? 0o040000 : 0o100000), 'Submission ZIP requires regular files and directories.')

      assert.ok(mode === 0 || mode === (directory ? 0o040755 : 0o100644), 'Submission ZIP requires normalized file permissions.')

      assert.ok(!entry.isEncrypted() && [0, 8].includes(entry.compressionMethod), 'Submission ZIP uses unsupported encryption or compression.')

      const header = await zip.readLocalFileHeaderPromise(entry)

      assert.ok(header.fileName.equals(entry.fileNameRaw), 'Submission ZIP local filename differs from its directory entry.')

      assert.equal(header.generalPurposeBitFlag, entry.generalPurposeBitFlag, 'Submission ZIP local flags differ from its directory entry.')

      assert.equal(header.compressionMethod, entry.compressionMethod, 'Submission ZIP local compression differs from its directory entry.')

      if ((entry.generalPurposeBitFlag & 8) === 0)
        assert.equal(header.crc32, entry.crc32, 'Submission ZIP local CRC differs from its directory entry.')

      assert.ok(entry.uncompressedSize <= maximumEntryBytes, 'Submission ZIP member exceeds the size limit.')

      total += entry.uncompressedSize

      assert.ok(total <= maximumTotalBytes, 'Submission ZIP exceeds the extracted size limit.')

      const content = await buffer(await zip.openReadStreamPromise(entry))

      assert.equal(content.length, entry.uncompressedSize, 'Submission ZIP member size mismatch.')

      assert.equal(crc32(content), entry.crc32, 'Submission ZIP member CRC mismatch.')

      if (directory) assert.equal(content.length, 0, 'Submission ZIP directory contains file data.')

      paths.set(normalized, directory)

      entries.push([name, mode || (directory ? 0o040755 : 0o100644), directory ? '' : hash(content)])
    }

    for (const path of paths.keys()) {
      const parts = path.split('/')

      for (let length = 1; length < parts.length; length++)
        assert.notEqual(paths.get(parts.slice(0, length).join('/')), false, 'Submission ZIP has a file/directory conflict.')
    }

    return entries.sort(([left], [right]) => left.localeCompare(right))
  } finally {
    zip.close()
  }
}

export const createSubmissionArchive = async directory => {
  assert.equal(basename(directory), rootName, 'Submission source must be the plugin directory.')

  const entries = []
  let total = 0

  const collect = async (path, name) => {
    const information = await lstat(path)

    assert.ok(!information.isSymbolicLink() && (information.isDirectory() || information.isFile()), 'Submission source must contain only regular files and directories.')

    assert.ok(entries.length < maximumEntries, 'Submission source has too many entries.')

    if (information.isDirectory()) {
      entries.push({ name: `${name}/`, content: null })

      for (const child of (await readdir(path)).sort()) await collect(join(path, child), `${name}/${child}`)
    } else {
      assert.ok(information.size <= maximumEntryBytes, 'Submission source member exceeds the size limit.')

      total += information.size

      assert.ok(total <= maximumTotalBytes, 'Submission source exceeds the extracted size limit.')

      entries.push({ name, content: await readFile(path) })
    }
  }

  await collect(directory, rootName)

  assert.ok(entries.some(entry => entry.name === `${rootName}/plugin.json`), 'Submission source is missing its plugin manifest.')

  for (const entry of entries) validatePath(entry.name)

  const zip = new ZipFile()
  const result = buffer(zip.outputStream)
  const metadata = { mtime: new Date(1980, 0, 1), forceDosTimestamp: true }

  zip.on('error', error => zip.outputStream.destroy(error))

  for (const entry of entries) {
    if (entry.content === null) zip.addEmptyDirectory(entry.name, { ...metadata, mode: 0o040755 })
    else zip.addBuffer(entry.content, entry.name, { ...metadata, mode: 0o100644 })
  }

  zip.end()

  const archive = await result

  await zipPayload(archive)

  return archive
}
