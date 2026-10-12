import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { parse, stringify } from 'yaml'

const template = await readFile(new URL('../../templates/pr-title.yml', import.meta.url), 'utf8')

const audit = async (t, workflow) => {
  const root = await mkdtemp(join(tmpdir(), 'way-pr-title-audit-'))

  t.after(() => rm(root, { recursive: true, force: true }))

  await symlink(fileURLToPath(new URL('../../node_modules/', import.meta.url)), join(root, 'node_modules'), 'dir')

  const scripts = join(root, 'way/scripts')
  const templates = join(root, 'way/templates')
  const workflows = join(root, 'example/.github/workflows')

  await mkdir(join(scripts, 'lib'), { recursive: true })

  await cp(new URL('./pr-title-audit.mjs', import.meta.url), join(scripts, 'lib/pr-title-audit.mjs'))

  await mkdir(templates, { recursive: true })

  await mkdir(workflows, { recursive: true })

  await mkdir(join(root, 'example/.git'))

  await cp(new URL('../audit-pr-title-workflows.mjs', import.meta.url), join(scripts, 'audit-pr-title-workflows.mjs'))

  await cp(new URL('../../templates/pr-title.yml', import.meta.url), join(templates, 'pr-title.yml'))

  await writeFile(join(workflows, 'pr-title.yml'), workflow)

  return spawnSync(process.execPath, [join(scripts, 'audit-pr-title-workflows.mjs')], { encoding: 'utf8' })
}

test('PR title audit accepts the canonical template and equivalent YAML formatting', async t => {
  for (const workflow of [template, stringify(parse(template), { collectionStyle: 'flow' })]) {
    const result = await audit(t, workflow)

    assert.equal(result.status, 0, result.stdout + result.stderr)
  }
})

for (const [name, workflow] of [
  ['commented workflow', template.split('\n').map(line => `# ${line}`).join('\n')],
  ['untrusted checkout', `${template}\n      - uses: actions/checkout@v7\n        with:\n          ref: \${{ github.event.pull_request.head.sha }}\n`],
  ['cache step', `${template}\n      - uses: actions/cache@v5\n`],
  ['run step', `${template}\n      - run: pnpm build\n`],
  ['incorrect fork event', template.replace('  pull_request_target:', '  pull_request:')],
  ['path-filtered validation', template.replace('  pull_request_target:', '  pull_request_target:\n    paths: [src/**]')],
  ['job container', template.replace('    runs-on:', '    container: example/unreviewed-image\n    runs-on:')],
  ['excessive token permissions', template.replace('  statuses: write', '  statuses: write\n  contents: write')],
  ['job permission override', template.replace('    runs-on:', '    permissions: write-all\n    runs-on:')],
  ['missing status permission', template.replace('  statuses: write\n', '')],
  ['literal token', template.replace('${{ secrets.GITHUB_TOKEN }}', 'literal-placeholder')],
  ['missing subject rule', template.replace(/^\s+subjectPattern:.*\n/mu, '\n')],
  ['mandatory scope', template.replace('requireScope: false', 'requireScope: true')],
  ['disabled label exemption', template.replace('          ignoreLabels:', '          # ignoreLabels:').replace('            autorelease: pending', '          # autorelease: pending')],
  ['skipped job', template.replace('    runs-on:', '    if: false\n    runs-on:')],
  ['skipped step', template.replace('        env:', '        if: false\n        env:')],
  ['ignored validation failure', template.replace('        env:', '        continue-on-error: true\n        env:')],
  ['types only in comments', template.replace('          types: |', '          # types: |').replace(/^ {12}(feat|fix|docs|style|chore|refactor|perf|test|ci|build|revert)$/gmu, '          # $1')]
]) {
  test(`PR title audit rejects ${name}`, async t => {
    const result = await audit(t, workflow)

    assert.equal(result.status, 1, result.stdout + result.stderr)

    assert.match(result.stdout, /missing or out of date/u)
  })
}

test('the canonical title pattern requires a lowercase first letter', () => {
  const workflow = parse(template)
  const pattern = new RegExp(workflow.jobs.lint.steps[0].with.subjectPattern, 'u')

  for (const subject of ['add useful behavior', 'a']) assert.ok(pattern.test(subject))

  for (const subject of ['Uppercase', '123', '!punctuation', ' leading space', ''])
    assert.equal(pattern.test(subject), false, subject)
})

test('the repository workflow stays aligned with its reusable template', async () => {
  assert.equal(await readFile(new URL('../../.github/workflows/pr-title.yml', import.meta.url), 'utf8'), template)
})
