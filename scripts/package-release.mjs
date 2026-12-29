import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { basename } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = new URL('../', import.meta.url)
const pkg = JSON.parse(await readFile(new URL('packages/way/package.json', root), 'utf8'))

if (!/^\d+\.\d+\.\d+$/u.test(pkg.version)) throw new Error('Release version must be stable semver.')

const output = new URL('dist/', root)

await mkdir(output, { recursive: true })

// Always recreate both marketplaces, even after a cached build or a 0.2 checkout.
await import('./build-plugin.mjs')

const submissions = new URL('submissions/', output)

await rm(submissions, { recursive: true, force: true })
await mkdir(submissions)

const archives = []
const checkArchive = name => {
  const entries = execFileSync('tar', ['-tzf', fileURLToPath(new URL(name, output))], { encoding: 'utf8' })
  const retired = entries.split('\n').find(path => /(?:^|\/)\.?mcp\.json$|(?:^|\/)santi020k-way\/runtime(?:\/|$)/u.test(path))

  if (retired) throw new Error(`Retired Way runtime in ${name}: ${retired}`)

  archives.push(name)
}

for (const host of ['codex', 'claude']) {
  const name = `santi020k-way-${host}-${pkg.version}.tgz`

  execFileSync('tar', ['-czf', fileURLToPath(new URL(name, output)), '-C', fileURLToPath(new URL(`packages/plugin/dist/${host}`, root)), '.'])

  const manifest = JSON.parse(execFileSync('tar', [
    '-xOzf', fileURLToPath(new URL(name, output)), `./santi020k-way/.${host}-plugin/plugin.json`
  ], { encoding: 'utf8' }))

  if (manifest.name !== 'santi020k-way' || manifest.version !== pkg.version)
    throw new Error(`Unexpected ${host} plugin identity.`)

  checkArchive(name)

  // Directory uploads expect the plugin itself at the root, without a marketplace wrapper.
  const zip = fileURLToPath(new URL(name.replace('.tgz', '.zip'), submissions))

  execFileSync('zip', ['-q', '-X', '-r', zip, '.'], { cwd: new URL(`packages/plugin/dist/${host}/santi020k-way/`, root) })
  execFileSync('unzip', ['-tq', zip])

  const files = execFileSync('unzip', ['-Z1', zip], { encoding: 'utf8' }).split('\n')

  for (const required of ['plugin.json', `.${host}-plugin/plugin.json`, 'README.md', 'assets/icon.png', 'skills/way-review/SKILL.md'])
    if (!files.includes(required)) throw new Error(`Missing ${required} in ${zip}`)
}

// Use the built plugin so every skill carries its scripts and Markdown references.
const marketplace = new URL('marketplace/', output)
const installer = new URL('installer/', output)

await Promise.all([marketplace, installer].map(directory => rm(directory, { recursive: true, force: true })))

await cp(new URL('packages/plugin/dist/claude/', root), marketplace, { recursive: true })

await Promise.all(['.agents', 'santi020k-way/.codex-plugin'].map(path => cp(new URL(`packages/plugin/dist/codex/${path}`, root), new URL(path, marketplace), { recursive: true })))

await mkdir(installer)

const installerSources = [
  'installer/way.mjs', 'installer/starters.mjs', 'installer/manifest.mjs',
  'installer/doctor.mjs', 'installer/diagnostics.mjs', 'installer/dashboard.mjs',
  'installer/README.md', 'LICENSE', 'templates/AGENTS.md', 'templates/CLAUDE.md'
]

await Promise.all(installerSources.map(path => cp(new URL(path, root), new URL(basename(path), installer))))

await cp(new URL('santi020k-way/skills/', marketplace), new URL('skills/', installer), { recursive: true })

const { version, description, license, author, homepage, engines } = pkg

await writeFile(new URL('package.json', installer), JSON.stringify({
  name: pkg.name, version, description, license, author, homepage, engines,
  repository: pkg.repository.url,
  bin: { way: 'way.mjs' },
  publishConfig: { access: 'public' }
}, null, 2))

execFileSync('npm', ['pack', '--ignore-scripts', '--silent', './installer'], { cwd: output })
checkArchive(`santi020k-way-${version}.tgz`)

const sums = await Promise.all(archives.map(async name => {
  const content = await readFile(new URL(name, output))

  return `${createHash('sha256').update(content).digest('hex')}  ${name}`
}))

await writeFile(new URL('SHA256SUMS', output), `${sums.join('\n')}\n`)

console.log(`Packaged ${archives.length} versioned archives with SHA-256 checksums.`)
