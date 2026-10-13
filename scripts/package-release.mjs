import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { releaseArchives, verifyPluginVersion } from './lib/release-files.mjs'
import { createSubmissionArchive } from './lib/submission-archives.mjs'

const root = new URL('../', import.meta.url)
const pkg = JSON.parse(await readFile(new URL('packages/way/package.json', root), 'utf8'))

if (!/^\d+\.\d+\.\d+$/u.test(pkg.version)) throw new Error('Release version must be stable semver.')

const output = new URL('dist/', root)

await mkdir(output, { recursive: true })

const archives = releaseArchives(pkg.version)

for (const archive of archives) {
  const source = fileURLToPath(new URL(archive.directory, root))
  const destination = new URL(archive.name, output)

  if (archive.host)
    await verifyPluginVersion(archive.format === 'tgz' ? join(source, 'santi020k-way') : source, archive.host, pkg.version)

  if (archive.format === 'tgz')
    execFileSync('tar', ['-czf', fileURLToPath(destination), '-C', source, '.'])
  else if (archive.format === 'zip')
    await writeFile(destination, await createSubmissionArchive(source))
  else
    execFileSync('pnpm', ['--dir', source, 'pack', '--pack-destination', fileURLToPath(output)], { stdio: 'inherit' })
}

const sums = await Promise.all(archives.map(async ({ name }) => {
  const content = await readFile(new URL(name, output))

  return `${createHash('sha256').update(content).digest('hex')}  ${name}`
}))

await writeFile(new URL('SHA256SUMS', output), `${sums.join('\n')}\n`)

console.log(`Packaged ${archives.length} versioned archives with SHA-256 checksums.`)
