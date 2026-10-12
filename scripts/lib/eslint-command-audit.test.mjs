import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { auditRepository } from '../../.agents/skills/enforce-quality-gates/scripts/audit-eslint-commands.mjs'

const auditCommand = async (t, command, script = 'lint') => {
  const root = await mkdtemp(join(tmpdir(), 'way-eslint-audit-'))

  t.after(() => rm(root, { recursive: true, force: true }))

  await writeFile(join(root, 'package.json'), JSON.stringify({ scripts: { [script]: command } }))

  return auditRepository(root)
}

for (const command of [
  'eslint . --max-warnings=0 && eslint scripts --max-warnings=5',
  'eslint . --max-warnings=0;eslint scripts',
  'eslint scripts | cat --max-warnings=0',
  'eslint . --max-warnings=0 --max-warnings=5',
  'eslint . -- --max-warnings=0',
  'pnpm exec eslint . && echo --max-warnings=0',
  'eslint . # --max-warnings=0'
]) {
  test(`ESLint budgets apply to each invocation: ${command}`, async t => {
    const findings = await auditCommand(t, command)

    assert.ok(findings.some(finding => finding.issue === 'missing --max-warnings=0'))
  })
}

for (const command of [
  'eslint \'.\' \'--max-warnings=0\'',
  'eslint . --max-warnings="0"',
  'pnpm exec eslint "src/a && b.ts" --max-warnings 0',
  'eslint . --max-warnings=0 && pnpm exec eslint scripts --max-warnings=0',
  'eslint . --max-warnings=0 && echo --quiet',
  'eslint . --max-warnings=0 # --quiet',
  'eslint . 2>&1 --max-warnings=0',
  'eslint . > --quiet --max-warnings=0',
  'eslint $(find . -name "*.js") --max-warnings=0',
  'eslint $(printf "%s" "$(find src -name \'*.js\')") --max-warnings=0',
  'eslint `find src -name "*.js"` --max-warnings=0',
  'echo eslint --quiet',
  'eslint . --max-warnings=0 -- --quiet',
  'eslint . --max-warnings=0 \\\n  --fix'
]) {
  test(`ESLint accepts correctly scoped and quoted options: ${command}`, async t => {
    assert.deepEqual(await auditCommand(t, command), [])
  })
}

for (const command of [
  'eslint \'.\' \'--quiet\' \'--max-warnings=0\'',
  'pnpm exec eslint . --quiet=true --max-warnings=0',
  './node_modules/.bin/eslint . --quiet --max-warnings=0',
  'eslint . --max-warnings=0 2>&1 --quiet',
  'eslint . --max-warnings=0 &> result.log --quiet',
  'eslint . --max-warnings=0 > result.log --quiet',
  'eslint . --max-warnings=0 $(find src) --quiet',
  'eslint . --max-warnings=0 `find src` --quiet'
]) {
  test(`ESLint rejects quoted or wrapped quiet options: ${command}`, async t => {
    const findings = await auditCommand(t, command)

    assert.ok(findings.some(finding => finding.issue === 'uses --quiet'))
  })
}

test('all package scripts with direct ESLint calls are audited', async t => {
  for (const script of ['check', 'pre-commit', 'format']) {
    const findings = await auditCommand(t, 'eslint .', script)

    assert.ok(findings.some(finding => finding.location === `script ${script}`))
  }
})

test('lint-staged arrays validate each direct ESLint invocation', async t => {
  const root = await mkdtemp(join(tmpdir(), 'way-eslint-staged-'))

  t.after(() => rm(root, { recursive: true, force: true }))

  await writeFile(join(root, 'package.json'), JSON.stringify({
    'lint-staged': {
      '*.ts': ['eslint --fix --max-warnings=0', 'eslint --quiet --max-warnings=0'],
      '*.js': 'eslint'
    }
  }))

  const findings = await auditRepository(root)

  assert.deepEqual(findings.map(({ location, issue }) => ({ location, issue })), [
    { location: 'lint-staged *.ts', issue: 'uses --quiet' },
    { location: 'lint-staged *.js', issue: 'missing --max-warnings=0' }
  ])
})
