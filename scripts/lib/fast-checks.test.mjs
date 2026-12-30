import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const lines = result => result.stdout.trim().split('\n')
const runner = fileURLToPath(new URL('../check-fast.mjs', import.meta.url))
const cli = fileURLToPath(new URL('../../node_modules/@santi020k/quality/bin/quality.js', import.meta.url))

test('the reviewed hook helper matches the pinned CLI export', () => {
  assert.deepEqual(readFileSync(new URL('../parallel-hooks.mjs', import.meta.url)), execFileSync(process.execPath, [cli, 'hooks', 'parallel-helper']))
})

test('pre-push only reuses passed offline fixtures on clean retries', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'way-retry-'))

  t.after(() => rmSync(cwd, { recursive: true, force: true }))

  const env = {
    PATH: process.env.PATH, HOME: cwd, GIT_CONFIG_NOSYSTEM: '1',
    QUALITY_HOOK: 'pre-push', npm_execpath: join(cwd, 'pnpm.mjs')
  }
  const git = (...args) => execFileSync('git', args, { cwd, env, encoding: 'utf8' }).trim()

  git('init', '-q', '-b', 'topic')
  writeFileSync(join(cwd, '.gitignore'), 'node_modules/\n')
  writeFileSync(env.npm_execpath, 'console.log(process.argv[3]); if (process.env.FAIL === process.argv[3]) process.exit(2)')
  const commit = () => {
    git('add', '.')
    git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.com', 'commit', '-qm', 'fixture')
  }

  commit()
  const run = (extra, input) => spawnSync(process.execPath, [runner], {
    cwd, env: { ...env, ...extra }, encoding: 'utf8', input
  })
  const record = () => `refs/heads/topic ${git('rev-parse', 'HEAD')} refs/heads/topic ${'0'.repeat(40)}\n`
  const live = ['check:policy', 'check:incremental', 'check:spelling', 'format:check']

  const failed = run({ FAIL: 'check:incremental' }, record())

  assert.equal(failed.status, 2)
  assert.deepEqual(lines(failed), live)
  assert.deepEqual(lines(run({}, record())), live)
  assert.deepEqual(lines(run({}, record())), [live[0], 'Reusing passed run check:incremental', ...live.slice(2)])
  mkdirSync(join(cwd, 'docs'))
  writeFileSync(join(cwd, 'docs', 'guide.md'), 'Example')
  commit()
  assert.deepEqual(lines(run({}, record())), [live[0], 'Reusing passed run check:incremental', ...live.slice(2)])
  assert.deepEqual(lines(run({ CI: 'true' }, record())), live)
  assert.deepEqual(lines(run({}, 'bad range\n')), live)
  writeFileSync(join(cwd, 'shared.json'), '{}')
  assert.deepEqual(lines(run({}, record())), live)
  commit()
  assert.deepEqual(lines(run({}, record())), live)
})
