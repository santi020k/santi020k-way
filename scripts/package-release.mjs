import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const root = new URL('../', import.meta.url)
const pkg = JSON.parse(await readFile(new URL('packages/way/package.json', root), 'utf8'))

if (!/^\d+\.\d+\.\d+$/u.test(pkg.version)) throw new Error('Release version must be stable semver.')

const output = new URL('dist/', root)

await mkdir(output, { recursive: true })

// Always recreate both marketplaces, even after a cached build or a 0.2 checkout.
await import('./build-plugin.mjs')

const archives = []

for (const host of ['codex', 'claude']) {
  const name = `santi020k-way-${host}-${pkg.version}.tgz`

  execFileSync('tar', ['-czf', fileURLToPath(new URL(name, output)), '-C', fileURLToPath(new URL(`packages/plugin/dist/${host}`, root)), '.'])

  const entries = execFileSync('tar', ['-tzf', fileURLToPath(new URL(name, output))], { encoding: 'utf8' })
  const retired = entries.split('\n').find(path => /(?:^|\/)\.?mcp\.json$|(?:^|\/)santi020k-way\/runtime(?:\/|$)/u.test(path))

  if (retired) throw new Error(`Retired Way runtime in ${name}: ${retired}`)

  archives.push(name)
}

const sums = await Promise.all(archives.map(async name => {
  const content = await readFile(new URL(name, output))

  return `${createHash('sha256').update(content).digest('hex')}  ${name}`
}))

await writeFile(new URL('SHA256SUMS', output), `${sums.join('\n')}\n`)

console.log(`Packaged ${archives.length} versioned archives with SHA-256 checksums.`)
