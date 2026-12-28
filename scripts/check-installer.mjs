import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const { version } = JSON.parse(readFileSync('dist/installer/package.json', 'utf8'))
const archive = resolve(`dist/santi020k-way-${version}.tgz`)
const sandbox = mkdtempSync(join(tmpdir(), 'way-install-'))
const project = join(sandbox, 'project')
const run = (...args) => execFileSync(process.execPath, [join(sandbox, 'package/way.mjs'), ...args], {
  cwd: project, encoding: 'utf8', stdio: 'pipe', env: { ...process.env, HOME: sandbox }
})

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
  assert.deepEqual(readdirSync(project), ['.agents'])
  assert.deepEqual(readdirSync(join(project, '.agents/skills')), ['way-review'])
  assert.ok(existsSync(join(project, '.agents/skills/way-review/references/quality.md')))
  const existing = join(project, '.agents/skills/way-review/SKILL.md')

  writeFileSync(existing, 'custom')
  writeFileSync(join(project, 'AGENTS.md'), 'mine')
  run()
  assert.equal(readFileSync(existing, 'utf8'), 'custom')
  assert.equal(readFileSync(join(project, 'AGENTS.md'), 'utf8'), 'mine')
  assert.equal(readFileSync(join(project, 'CLAUDE.md'), 'utf8'), readFileSync('templates/CLAUDE.md', 'utf8'))
  assert.ok(existsSync(join(project, '.claude/skills/merge-into-release/scripts/git-task.mjs')))
  assert.doesNotMatch(run(), /Added/u)
  rmSync(join(project, '.claude'), { recursive: true })
  symlinkSync(sandbox, join(project, '.claude'), 'dir')
  assert.throws(() => run('claude'))
  assert.ok(!existsSync(join(sandbox, 'skills')))
} finally {
  rmSync(sandbox, { recursive: true, force: true })
}
