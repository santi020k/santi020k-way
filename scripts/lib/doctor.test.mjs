import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const skills = new URL('../../skills/', import.meta.url)
const doctor = new URL('../../installer/doctor.mjs', import.meta.url)
const setup = t => {
  const root = mkdtempSync(join(tmpdir(), 'way-doctor-'))
  const path = name => join(root, name)
  const project = name => mkdirSync(path(`projects/${name}/.git`), { recursive: true })
  const run = (...args) => spawnSync(process.execPath, [
    '--input-type=module', '-e', `import {runDoctor} from ${JSON.stringify(doctor.href)};runDoctor(process.argv.slice(1),${JSON.stringify(fileURLToPath(skills))})`, '--', ...args
  ], { cwd: root, encoding: 'utf8' })

  t.after(() => rmSync(root, { recursive: true, force: true }))

  return { run, project, path }
}

test('doctor keeps reports private, compares matching checks and separates absent projects', t => {
  const { project, run, path } = setup(t)
  const workspace = ['--workspace', 'projects', '--json']

  project('library')
  project('retired')
  project('<img onerror=alert(1)>')
  mkdirSync(path('projects/untracked'))
  symlinkSync(path('projects/library'), path('projects/linked'), 'dir')
  writeFileSync(path('projects/library/package.json'), JSON.stringify({ name: 'private-detail' }))
  const first = run(...workspace, '--save', 'first.json', '--dashboard', 'health.html')

  assert.equal(first.status, 0, first.stderr)
  assert.doesNotMatch(first.stdout, /private-detail|linked"|untracked"/u)
  assert.equal(readFileSync(path('first.json'), 'utf8'), first.stdout)
  assert.equal(JSON.parse(first.stdout).projects.length, 3)
  assert.equal(statSync(path('health.html')).mode & 0o077, 0)
  const html = readFileSync(path('health.html'), 'utf8')

  assert.match(html, /&lt;img onerror/u)
  assert.doesNotMatch(html, /<img|private-detail/u)
  rmSync(path('projects/retired'), { recursive: true })
  writeFileSync(path('projects/library/quality.yml'), 'version: 1\nextends: "@santi020k/way@1"\n')
  project('new')
  const second = run(...workspace, '--compare', 'first.json', '--check')

  assert.equal(second.status, 1, second.stderr)
  const report = JSON.parse(second.stdout)

  assert.equal(report.absent, 1)
  assert.equal(report.summary.resolved, 1)
  const quality = report.reviews.find(item => item.id === 'quality-preset')

  assert.equal(quality.count, 2)
  assert.equal(quality.recurring, 1)
  assert.ok(report.summary.recurring > 0)
  assert.ok(report.summary.new > 0)
  assert.equal(report.summary.new + report.summary.recurring, report.summary.review)
  assert.equal(run(...workspace, '--save', 'first.json').status, 2)
  assert.equal(readFileSync(path('first.json'), 'utf8'), first.stdout)
})

test('doctor defaults to inspection and refuses ambiguous input or unsafe output', t => {
  const { project, run, path } = setup(t)

  assert.equal(run().status, 0)
  assert.deepEqual(readdirSync(path('.')), [])
  assert.equal(run('--workspace', '.').status, 2)
  assert.equal(run('--unknown').status, 2)
  project('app')
  writeFileSync(path('invalid.json'), '{"schema":1,"projects":[false]}')
  assert.equal(run('--compare', 'invalid.json').status, 2)
  assert.equal(run('--save', 'same', '--dashboard', './same').status, 2)
  symlinkSync(path('invalid.json'), path('linked'))
  assert.equal(run('--save', 'linked').status, 2)
  assert.equal(run('--workspace', 'projects', '--dashboard', 'linked').status, 2)
  assert.equal(readFileSync(path('invalid.json'), 'utf8'), '{"schema":1,"projects":[false]}')
})
