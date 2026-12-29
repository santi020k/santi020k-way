import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const { version } = JSON.parse(readFileSync('dist/installer/package.json', 'utf8'))
const archive = resolve(`dist/santi020k-way-${version}.tgz`)
const sandbox = mkdtempSync(join(tmpdir(), 'way-install-'))
const project = join(sandbox, 'project')
const runIn = (cwd, ...args) => execFileSync(process.execPath, [join(sandbox, 'package/way.mjs'), ...args], {
  cwd, encoding: 'utf8', stdio: 'pipe', env: { ...process.env, HOME: sandbox }
})
const run = (...args) => runIn(project, ...args)

try {
  execFileSync('tar', ['-xzf', archive, '-C', sandbox])
  const manifest = JSON.parse(readFileSync(join(sandbox, 'package/package.json'), 'utf8'))

  assert.equal(manifest.name, '@santi020k/way')
  assert.equal(manifest.version, version)
  assert.equal(manifest.repository, 'git+https://github.com/santi020k/santi020k-way.git')
  assert.equal(manifest.bin.way, 'way.mjs')
  assert.equal(manifest.scripts, undefined)
  mkdirSync(project)
  assert.deepEqual(run('list').trim().split('\n'), readdirSync('skills').sort())
  assert.throws(() => run('codex', 'way-review', '../outside'))
  assert.deepEqual(readdirSync(project), [])
  run('codex', 'way-review')
  assert.deepEqual(readdirSync(project).sort(), ['.agents', '.way'])
  assert.deepEqual(readdirSync(join(project, '.agents/skills')), ['way-review'])
  assert.ok(existsSync(join(project, '.agents/skills/way-review/references/quality.md')))
  const installed = JSON.parse(readFileSync(join(project, '.way/manifest.json'), 'utf8'))

  assert.equal(installed.version, version)
  assert.deepEqual(installed.skills, { codex: ['way-review'], claude: [] })
  assert.match(run('upgrade', '--dry-run'), /up to date/u)
  const existing = join(project, '.agents/skills/way-review/SKILL.md')

  writeFileSync(existing, 'custom')
  writeFileSync(join(project, 'AGENTS.md'), 'mine')
  run()
  assert.equal(readFileSync(existing, 'utf8'), 'custom')
  assert.equal(readFileSync(join(project, 'AGENTS.md'), 'utf8'), 'mine')
  assert.equal(readFileSync(join(project, 'CLAUDE.md'), 'utf8'), readFileSync('templates/CLAUDE.md', 'utf8'))
  assert.ok(existsSync(join(project, '.claude/skills/merge-into-release/scripts/git-task.mjs')))
  assert.doesNotMatch(run(), /Added/u)
  assert.throws(() => run('upgrade'), error => /was modified after Way installed it/u.test(error.stderr))
  assert.equal(readFileSync(existing, 'utf8'), 'custom')
  const starter = join(sandbox, 'starter')

  mkdirSync(starter)
  assert.match(runIn(starter, 'init', 'library'), /Next steps/u)
  assert.match(readFileSync(join(starter, 'AGENTS.md'), 'utf8'), /# Library guide/u)
  assert.match(readFileSync(join(starter, 'quality.yml'), 'utf8'), /extends: "@santi020k\/way"/u)
  assert.ok(existsSync(join(starter, '.claude/skills/way-release/SKILL.md')))
  assert.match(runIn(starter, 'upgrade'), /up to date/u)
  const result = JSON.parse(runIn(starter, 'doctor', '--json', '--dashboard', 'health.html', '--save', 'before.json'))

  assert.equal(result.projects[0].kind, 'library')
  assert.ok(result.projects[0].checks.some(item => item.id === 'codex-skills' && item.status === 'pass'))
  assert.match(readFileSync(join(starter, 'health.html'), 'utf8'), /Repository health/u)
  assert.match(runIn(starter, 'doctor', '--compare', 'before.json'), /0 new/u)
  rmSync(join(project, '.claude'), { recursive: true })
  symlinkSync(sandbox, join(project, '.claude'), 'dir')
  assert.throws(() => run('claude'))
  assert.throws(() => run('upgrade', 'claude'))
  assert.ok(!existsSync(join(sandbox, 'skills')))
} finally {
  rmSync(sandbox, { recursive: true, force: true })
}
