import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const installer = fileURLToPath(new URL('../install-quality-hooks.mjs', import.meta.url))
const manifest = JSON.parse(await readFile(new URL('../../package.json', import.meta.url), 'utf8'))
const required = manifest.devDependencies['@santi020k/quality']

const hookFixture = async t => {
  const root = await mkdtemp(join(tmpdir(), 'way-hooks-'))

  t.after(() => rm(root, { recursive: true, force: true }))

  const bin = join(root, 'bin')
  const log = join(root, 'installed')

  await mkdir(bin)

  const env = { ...process.env, CI: '', PATH: bin }
  const run = (...args) => spawnSync(process.execPath, [installer, ...args], { cwd: root, env, encoding: 'utf8' })
  const fake = (name, body) => writeFile(join(bin, name), `#!${process.execPath}\n${body}\n`, { mode: 0o755 })

  return { root, log, env, run, fake }
}

await test('hook setup handles CI, archives, and missing tools', async t => {
  const { root, env, run, fake } = await hookFixture(t)

  // CI bypasses Git and Quality altogether; archives skip only automatic setup.
  assert.equal(spawnSync(process.execPath, [installer], { cwd: root, env: { ...env, CI: 'true' } }).status, 0)

  assert.equal(run('--automatic').status, 0)

  assert.notEqual(run().status, 0)

  await fake('git', 'console.log(process.cwd())')

  assert.equal(run('--automatic').status, 0)

  assert.match(run().stderr, new RegExp(`Quality CLI ${required.replaceAll('.', '\\.')} is required\\. Run pnpm install --frozen-lockfile`, 'u'))

  assert.equal(run().status, 1)
})

// Outdated and newer CLIs are both rejected; only the pinned version installs hooks.
for (const mismatch of ['4.6.0', '99.0.0']) {
  test(`hook setup rejects mismatched quality ${mismatch}`, async t => {
    const { log, run, fake } = await hookFixture(t)

    await fake('git', 'console.log(process.cwd())')

    await fake('quality', `import { writeFileSync } from 'node:fs'; if (process.argv[2] === '--version') console.log('quality ${mismatch}'); else writeFileSync(${JSON.stringify(log)}, 'unexpected')`)

    const automatic = run('--automatic')

    assert.equal(automatic.status, 0, automatic.stderr)

    assert.match(automatic.stderr, /Unsupported Quality CLI version.*pnpm install --frozen-lockfile/u)

    const explicit = run()

    assert.equal(explicit.status, 1)

    assert.match(explicit.stderr, /Unsupported Quality CLI version.*pnpm install --frozen-lockfile/u)

    await assert.rejects(readFile(log), { code: 'ENOENT' }, `quality ${mismatch} must not install hooks`)
  })
}

await test('hook setup installs with the pinned quality and reports installation failures', async t => {
  const { log, run, fake } = await hookFixture(t)

  await fake('git', 'console.log(process.cwd())')

  await fake('quality', `import { writeFileSync } from 'node:fs'; if (process.argv[2] === '--version') console.log('quality ${required}'); else writeFileSync(${JSON.stringify(log)}, process.argv.slice(2).join(' '))`)

  assert.equal(run().status, 0)

  assert.equal(await readFile(log, 'utf8'), 'hooks install')

  await fake('quality', `if (process.argv[2] === '--version') console.log('quality ${required}'); else process.exit(1)`)

  assert.notEqual(run('--automatic').status, 0, 'Hook conflicts must fail even during automatic setup')

  await fake('quality', 'process.exit(1)')

  assert.notEqual(run('--automatic').status, 0, 'A broken tool must not be treated as missing')
})

await test('hook setup does not treat a nested source archive as its enclosing repository', async t => {
  const root = await mkdtemp(join(tmpdir(), 'way-nested-archive-'))

  t.after(() => rm(root, { recursive: true, force: true }))

  const archive = join(root, 'source-archive')
  const bin = join(root, 'bin')
  const log = join(root, 'installed')

  const fixtureEnvironment = {
    ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_'))),
    CI: '',
    PATH: `${bin}${delimiter}${process.env.PATH}`
  }

  await mkdir(archive)

  await mkdir(bin)

  execFileSync('git', ['init', '--quiet', root], { env: fixtureEnvironment })

  await writeFile(join(bin, 'quality'), `#!${process.execPath}\nimport { writeFileSync } from 'node:fs'; if (process.argv[2] === '--version') console.log('quality ${required}'); else writeFileSync(${JSON.stringify(log)}, 'installed')\n`, { mode: 0o755 })

  const run = (...args) => spawnSync(process.execPath, [installer, ...args], {
    cwd: archive,
    env: fixtureEnvironment,
    encoding: 'utf8'
  })

  const automatic = run('--automatic')

  assert.equal(automatic.status, 0, automatic.stderr)

  await assert.rejects(readFile(log), { code: 'ENOENT' })

  const explicit = run()

  assert.equal(explicit.status, 1)

  assert.match(explicit.stderr, /repository root/u)

  await assert.rejects(readFile(log), { code: 'ENOENT' })

  const owningRoot = spawnSync(process.execPath, [installer], {
    cwd: root,
    env: fixtureEnvironment,
    encoding: 'utf8'
  })

  assert.equal(owningRoot.status, 0, owningRoot.stderr)

  assert.equal(await readFile(log, 'utf8'), 'installed')
})
