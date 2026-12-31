import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'

import { inspectProject } from '../../installer/diagnostics.mjs'

// Each test owns its fixtures and removes them when it ends.
const fixture = (t, files = {}) => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'way-diagnostics-')))

  t.after(() => rmSync(root, { recursive: true, force: true }))

  for (const [file, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, file)), { recursive: true })
    writeFileSync(join(root, file), typeof content === 'string' ? content : JSON.stringify(content))
  }

  return root
}

const build = '---\nname: way-build\nversion: 0.4.0\n---\nUse [quality](references/quality.md).\n'
const review = '---\nname: way-review\n---\nReview the diff.\n'
const skill = (prefix, overrides = {}) => ({
  [`${prefix}/way-build/SKILL.md`]: build,
  [`${prefix}/way-build/references/quality.md`]: '# Quality\n',
  [`${prefix}/way-review/SKILL.md`]: review,
  ...overrides
})
const packaged = t => fixture(t, skill('.'))
const byId = result => Object.fromEntries(result.checks.map(item => [item.id, item]))
const statuses = result => Object.fromEntries(result.checks.map(item => [item.id, item.status]))
const sha = text => createHash('sha256').update(text).digest('hex')
const manifest = (fields = {}) => ({ schema: 1, package: '@santi020k/way', version: '0.4.0', skills: { codex: [], claude: [] }, files: {}, ...fields })
const leaks = /private-marker|outside-marker|way-diagnostics-/

test('a complete library project passes every check', t => {
  const bundled = packaged(t)
  const root = fixture(t, {
    ...skill('.agents/skills'),
    ...skill('.claude/skills'),
    'package.json': {
      name: 'example',
      version: '1.0.0',
      scripts: { lint: 'eslint . --max-warnings=0', typecheck: 'tsc --noEmit' },
      devDependencies: { eslint: '^9.0.0' },
      'lint-staged': { '*.ts': ['eslint --max-warnings 0'] }
    },
    'pnpm-lock.yaml': '',
    'tsconfig.json': '{}',
    'quality.yml': 'version: 1\nextends: "@santi020k/way@1"\n',
    '.changeset/config.json': '{}',
    '.github/workflows/release.yml': 'on: workflow_dispatch\n',
    'AGENTS.md': 'Use way-build and way-review.\n',
    'CLAUDE.md': '@AGENTS.md\n'
  })
  const result = inspectProject(root, bundled)

  assert.equal(result.kind, 'library')
  assert.deepEqual(result.checks.filter(item => item.status !== 'pass'), [])
  assert.match(byId(result)['claude-instructions'].detail, /cited Way skills are available/)

  for (const item of result.checks) {
    assert.deepEqual(Object.keys(item), ['id', 'label', 'status', 'detail', 'action'])
    assert.match(item.id, /^[a-z][a-z0-9-]*$/)
  }

  assert.equal(new Set(result.checks.map(item => item.id)).size, result.checks.length)
})

test('a drifting website reports actionable findings without leaking content', t => {
  const bundled = packaged(t)
  const root = fixture(t, {
    ...skill('.agents/skills', { '.agents/skills/way-review/SKILL.md': `${review}Local note.\n` }),
    ...skill('.claude/skills', { '.claude/skills/way-build/SKILL.md': build.replace('0.4.0', '0.3.0') }),
    'package.json': {
      name: 'site',
      scripts: { lint: 'eslint . --quiet', 'lint:ci': 'pnpm build && eslint src' },
      dependencies: { astro: '^5.0.0' }
    },
    'astro.config.mjs': 'export default {}\n',
    'tsconfig.json': '{}',
    'quality.yml': 'version: 1\n',
    'AGENTS.md': 'Use way-build. private-marker-value\n'
  })

  rmSync(join(root, '.agents/skills/way-build/references'), { recursive: true })

  const result = inspectProject(root, bundled)
  const checks = byId(result)

  assert.equal(result.kind, 'website')
  assert.deepEqual(statuses(result), {
    hosts: 'pass',
    'codex-instructions': 'pass',
    'codex-skills': 'review',
    'claude-instructions': 'review',
    'claude-skills': 'review',
    'package-manager': 'review',
    'quality-preset': 'review',
    'lint-warnings': 'review',
    typecheck: 'review',
    ci: 'review',
    release: 'review'
  })
  assert.match(checks['codex-skills'].detail, /missing references: way-build/)
  assert.match(checks['codex-skills'].detail, /differs from the bundled copy: way-review/)
  assert.doesNotMatch(checks['codex-skills'].detail, /out of date|outdated/i)
  assert.match(checks['codex-skills'].action, /^Preview with npx @santi020k\/way upgrade --dry-run first/)
  assert.match(checks['claude-skills'].detail, /unrecognized version: way-build/)
  assert.match(checks['claude-instructions'].action, /@AGENTS\.md/)
  assert.match(checks['lint-warnings'].detail, /^2 ESLint/)

  for (const item of result.checks) assert.doesNotMatch(`${item.detail} ${item.action}`, leaks)
  for (const id of ['codex-skills', 'claude-skills']) assert.doesNotMatch(checks[id].action, /\b(?:remove|delete)\b/i)
})

test('the manifest separates outdated managed skills from local edits', t => {
  const old = build.replace('0.4.0', '0.3.0')
  const root = fixture(t, {
    ...skill('.agents/skills', { '.agents/skills/way-build/SKILL.md': old, '.agents/skills/way-review/SKILL.md': `${review}Local note.\n` }),
    '.way/manifest.json': manifest({
      version: 'private-marker-version',
      skills: { codex: ['private-marker-skill', 'way-build', 'way-review'], claude: ['way-review'] },
      files: {
        '.agents/skills/way-build/SKILL.md': { sha256: sha(old), kind: 'skill' },
        '.agents/skills/way-build/references/quality.md': { sha256: sha('# Quality\n'), kind: 'skill' },
        '.agents/skills/way-review/SKILL.md': { sha256: sha(review), kind: 'skill' },
        '.claude/skills/way-review/SKILL.md': { sha256: sha(review), kind: 'skill' }
      }
    })
  })
  const result = inspectProject(root, packaged(t))
  const checks = byId(result)

  assert.equal(checks.manifest.status, 'pass')
  assert.equal(checks['codex-skills'].status, 'review')
  assert.match(checks['codex-skills'].detail, /out of date and unmodified: way-build/)
  assert.match(checks['codex-skills'].detail, /differs from the bundled copy: way-review/)
  assert.doesNotMatch(checks['codex-skills'].detail, /unrecognized/)
  assert.equal(checks['claude-skills'].status, 'review')
  assert.match(checks['claude-skills'].detail, /managed but not installed: way-review/)
  assert.match(checks['claude-skills'].action, /^Preview with npx @santi020k\/way upgrade --dry-run first/)

  for (const item of result.checks) assert.doesNotMatch(`${item.detail} ${item.action}`, leaks)
  for (const id of ['codex-skills', 'claude-skills']) assert.doesNotMatch(checks[id].action, /\b(?:remove|delete)\b/i)
})

test('a starter manifest identifies an empty project without inventing hosts', t => {
  const root = fixture(t, { '.way/manifest.json': manifest({ starter: 'website' }) })
  const result = inspectProject(root, packaged(t))
  const checks = byId(result)

  assert.equal(result.kind, 'website')
  assert.equal(checks.manifest.status, 'pass')
  assert.equal(checks.hosts.status, 'review')

  for (const id of ['codex-instructions', 'codex-skills', 'claude-instructions', 'claude-skills']) assert.equal(checks[id].status, 'skip')
})

test('linked or invalid manifests are not trusted', t => {
  const outside = fixture(t, { 'manifest.json': manifest({ starter: 'native', skills: { codex: ['way-review'] } }) })
  const root = fixture(t)
  const bundled = packaged(t)

  symlinkSync(outside, join(root, '.way'))

  let result = inspectProject(root, bundled)

  assert.equal(result.kind, 'other')
  assert.equal(byId(result).manifest.status, 'skip')
  assert.equal(byId(result)['codex-skills'].status, 'skip')

  unlinkSync(join(root, '.way'))
  mkdirSync(join(root, '.way'))
  symlinkSync(join(outside, 'manifest.json'), join(root, '.way/manifest.json'))
  result = inspectProject(root, bundled)
  assert.equal(result.kind, 'other')
  assert.equal(byId(result).manifest.status, 'skip')

  unlinkSync(join(root, '.way/manifest.json'))
  writeFileSync(join(root, '.way/manifest.json'), JSON.stringify(manifest({ schema: 2, starter: 'native', files: { '../escape': { sha256: sha('x') } } })))
  result = inspectProject(root, bundled)
  assert.equal(result.kind, 'other')
  assert.equal(byId(result).manifest.status, 'review')
})

test('a single-host partial install is accepted', t => {
  const bundled = packaged(t)
  const root = fixture(t, { '.claude/skills/way-review/SKILL.md': review, '.claude/skills/project-only/SKILL.md': 'x' })
  const result = inspectProject(root, bundled)
  const checks = byId(result)

  assert.equal(result.kind, 'other')
  assert.match(checks.hosts.detail, /Claude Code only/)
  assert.equal(checks.hosts.status, 'pass')
  assert.equal(checks['claude-instructions'].status, 'pass')
  assert.equal(checks['claude-skills'].status, 'pass')
  assert.match(checks['claude-skills'].detail, /^1 of 2 /)
  assert.equal(checks['codex-instructions'].status, 'skip')
  assert.equal(checks['codex-skills'].status, 'skip')
  assert.equal(checks.release.status, 'skip')
  assert.equal(checks['lint-warnings'].status, 'skip')
})

test('native projects need a tagged release workflow', t => {
  const bundled = packaged(t)
  const root = fixture(t, {
    'App.xcodeproj/project.pbxproj': '',
    'quality.yml': 'version: 1\nextends:\n  - "@team/quality-preset"\n',
    '.github/workflows/ci.yml': 'on: pull_request\n'
  })

  let checks = byId(inspectProject(root, bundled))

  assert.equal(inspectProject(root, bundled).kind, 'native')
  assert.equal(checks.release.status, 'review')
  assert.match(checks.release.action, /tagged releases/)
  assert.equal(checks['quality-preset'].status, 'pass')
  assert.match(checks['quality-preset'].detail, /custom preset/)

  writeFileSync(join(root, '.github/workflows/release.yml'), 'on: push\n')
  checks = byId(inspectProject(root, bundled))
  assert.equal(checks.release.status, 'pass')
})

test('links that leave the project are never inspected', t => {
  const bundled = packaged(t)
  const outside = fixture(t, { 'AGENTS.md': 'outside-marker way-review\n', 'way-build/SKILL.md': 'changed', 'claude/skills/way-review/SKILL.md': 'changed' })
  const root = fixture(t, { 'docs/guide.md': 'Use way-review.\n', '.agents/skills/.keep': '' })

  symlinkSync(join(outside, 'AGENTS.md'), join(root, 'AGENTS.md'))
  symlinkSync(join(outside, 'way-build'), join(root, '.agents/skills/way-build'))
  symlinkSync(join(outside, 'claude'), join(root, '.claude'))
  symlinkSync(join(root, 'docs/guide.md'), join(root, 'CLAUDE.md'))

  const checks = byId(inspectProject(root, bundled))

  assert.equal(checks['codex-instructions'].status, 'skip')
  assert.equal(checks['codex-skills'].status, 'skip')
  assert.match(checks['codex-skills'].detail, /linked and not inspected: way-build/)
  assert.equal(checks['claude-skills'].status, 'skip')
  assert.equal(checks['claude-instructions'].status, 'pass')

  for (const item of Object.values(checks)) assert.doesNotMatch(`${item.detail} ${item.action}`, leaks)
})
