import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'

const gitEnvironment = () => Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')))

test('Quality v2 plans transitive consumers and conservative fallbacks', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'way-quality-v2-'))
  const env = gitEnvironment()
  const git = (...args) => execFileSync('git', args, { cwd, env, stdio: 'pipe' }).toString().trim()

  const write = path => {
    mkdirSync(dirname(join(cwd, path)), { recursive: true })

    writeFileSync(join(cwd, path), 'fixture\n')
  }

  const plan = base => JSON.parse(execFileSync(process.env.QUALITY_BINARY || 'quality', ['impact', 'plan', '--base', base, '--head', 'HEAD', '--format', 'json'], { cwd, env, encoding: 'utf8' }))

  try {
    git('init', '-q')

    git('config', 'user.name', 'CI fixture')

    git('config', 'user.email', 'ci@example.test')

    copyFileSync(new URL('../quality-impact.json', import.meta.url), join(cwd, 'quality-impact.json'))

    git('add', '.')

    git('commit', '-qm', 'initial policy')

    const all = ['browser', 'catalog', 'plugin', 'website']

    for (const [path, expected] of [
      ['apps/website/src/page.astro', ['browser', 'catalog', 'website']],
      ['packages/way/src/catalog.ts', all],
      ['standards/core.md', all],
      ['pnpm-lock.yaml', all],
      ['unknown.txt', all]
    ]) {
      const base = git('rev-parse', 'HEAD')

      write(path)

      git('add', '.')

      git('commit', '-qm', 'change fixture')

      assert.deepEqual(plan(base).selected.map(node => node.id).sort(), expected, path)
    }

    assert.equal(plan('missing-ref').selected.length, 4)

    const base = git('rev-parse', 'HEAD')

    git('rm', 'standards/core.md')

    git('commit', '-qm', 'delete shared source')

    assert.equal(plan(base).selected.length, 4)
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
})

test('the reusable workflow aggregate rejects skipped or missing selected jobs', () => {
  const workflow = readFileSync(new URL('../.github/workflows/check.yml', import.meta.url), 'utf8')
  const gate = workflow.split('      - name: Require validation and planning')[1]?.split('        run: |\n')[1]?.replace(/^ {10}/gmu, '')

  assert.ok(gate)

  for (const [validation, impact, expected] of [
    ['success', 'success', 0],
    ['skipped', 'success', 1],
    ['success', 'cancelled', 1],
    ['success', '', 1],
    ['failure', 'success', 1]
  ]) {
    const result = spawnSync('bash', ['-e', '-c', gate], {
      env: { ...process.env, VALIDATION: validation, IMPACT: impact }
    })

    assert.equal(result.status, expected)
  }
})
