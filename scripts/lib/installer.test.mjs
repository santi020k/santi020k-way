import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { appendFileSync, cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../../', import.meta.url))
const hash = data => createHash('sha256').update(data).digest('hex')

// Mirrors the npm package layout in a temporary directory so tests can change the "next" release.
const setup = t => {
  const sandbox = mkdtempSync(join(tmpdir(), 'way-installer-'))
  const pkg = join(sandbox, 'package')

  t.after(() => rmSync(sandbox, { recursive: true, force: true }))
  mkdirSync(pkg)
  for (const file of ['manifest.mjs', 'starters.mjs', 'way.mjs']) cpSync(join(root, 'installer', file), join(pkg, file))

  for (const name of ['AGENTS.md', 'CLAUDE.md']) cpSync(join(root, 'templates', name), join(pkg, name))

  cpSync(join(root, 'skills'), join(pkg, 'skills'), { recursive: true })
  writeFileSync(join(pkg, 'package.json'), JSON.stringify({ name: '@santi020k/way', version: '0.4.0' }))

  const project = (name = 'project') => {
    const directory = join(sandbox, name)

    mkdirSync(directory, { recursive: true })

    const run = (...args) => spawnSync(process.execPath, [join(pkg, 'way.mjs'), ...args], {
      cwd: directory, encoding: 'utf8', env: { ...process.env, HOME: sandbox }
    })
    const path = file => join(directory, file)
    const read = file => readFileSync(path(file), 'utf8')
    const manifest = () => JSON.parse(read('.way/manifest.json'))

    return { directory, run, path, read, manifest }
  }

  return { sandbox, pkg, project }
}

test('install records checksums for every file it adds', t => {
  const { project } = setup(t)
  const { run, read, manifest } = project()

  assert.equal(run('codex', 'way-review').status, 0)

  const data = manifest()

  assert.equal(data.schema, 1)
  assert.equal(data.version, '0.4.0')
  assert.deepEqual(data.skills, { codex: ['way-review'], claude: [] })
  assert.deepEqual(data.files['.agents/skills/way-review/SKILL.md'], {
    sha256: hash(read('.agents/skills/way-review/SKILL.md')), kind: 'skill'
  })
  assert.ok(Object.keys(data.files).every(file => file.startsWith('.agents/skills/way-review/')))
  assert.match(run('upgrade').stdout, /up to date/u)
})

test('upgrade previews changes and replaces only unmodified files', t => {
  const { pkg, project } = setup(t)
  const { run, read, path, manifest } = project()

  run('codex', 'way-review')
  run('codex', 'way-build')
  appendFileSync(join(pkg, 'skills/way-review/SKILL.md'), '\nNew guidance.\n')
  appendFileSync(join(pkg, 'skills/way-build/SKILL.md'), '\nNew guidance.\n')
  writeFileSync(join(pkg, 'skills/way-review/NEW.md'), 'new file\n')
  writeFileSync(path('.agents/skills/way-build/SKILL.md'), 'custom')

  const before = manifest()
  const preview = run('upgrade', '--dry-run')

  assert.equal(preview.status, 1)
  assert.match(preview.stdout, /Would update \.agents\/skills\/way-review\/SKILL\.md/u)
  assert.match(preview.stdout, /Would add \.agents\/skills\/way-review\/NEW\.md/u)
  assert.match(preview.stderr, /Conflict: \.agents\/skills\/way-build\/SKILL\.md was modified/u)
  assert.doesNotMatch(read('.agents/skills/way-review/SKILL.md'), /New guidance/u)
  assert.ok(!existsSync(path('.agents/skills/way-review/NEW.md')))
  assert.deepEqual(manifest(), before)

  const result = run('upgrade')

  assert.equal(result.status, 1)
  assert.match(result.stdout, /Updated \.agents\/skills\/way-review\/SKILL\.md/u)
  assert.match(result.stdout, /Available but not installed in \.agents\/skills/u)
  assert.match(read('.agents/skills/way-review/SKILL.md'), /New guidance/u)
  assert.equal(read('.agents/skills/way-review/NEW.md'), 'new file\n')
  assert.equal(read('.agents/skills/way-build/SKILL.md'), 'custom')

  const after = manifest()

  assert.equal(after.files['.agents/skills/way-review/SKILL.md'].sha256, hash(read('.agents/skills/way-review/SKILL.md')))
  assert.equal(after.files['.agents/skills/way-review/NEW.md'].kind, 'skill')
  assert.deepEqual(after.files['.agents/skills/way-build/SKILL.md'], before.files['.agents/skills/way-build/SKILL.md'])
  assert.ok(!existsSync(path('.claude')))
})

test('upgrade never follows symlinks or replaces untracked files', t => {
  const { sandbox, pkg, project } = setup(t)
  const { run, read, path } = project()
  const outside = join(sandbox, 'outside.md')

  run('codex', 'way-review')
  run('codex', 'way-build')
  writeFileSync(outside, 'outside')
  rmSync(path('.agents/skills/way-review/SKILL.md'))
  symlinkSync(outside, path('.agents/skills/way-review/SKILL.md'))
  appendFileSync(join(pkg, 'skills/way-review/SKILL.md'), '\nNew guidance.\n')
  writeFileSync(join(pkg, 'skills/way-build/EXTRA.md'), 'packaged')
  writeFileSync(path('.agents/skills/way-build/EXTRA.md'), 'local')

  const result = run('upgrade')

  assert.equal(result.status, 1)
  assert.match(result.stderr, /SKILL\.md is a symlink/u)
  assert.match(result.stderr, /EXTRA\.md is untracked/u)
  assert.equal(readFileSync(outside, 'utf8'), 'outside')
  assert.ok(lstatSync(path('.agents/skills/way-review/SKILL.md')).isSymbolicLink())
  assert.equal(read('.agents/skills/way-build/EXTRA.md'), 'local')
})

test('upgrade removes unmodified obsolete skills and reports missing ones', t => {
  const { pkg, project } = setup(t)
  const { run, path, manifest } = project()

  for (const skill of ['way-review', 'way-build', 'polish-design']) run('claude', skill)

  rmSync(join(pkg, 'skills/way-review'), { recursive: true })
  rmSync(join(pkg, 'skills/way-build'), { recursive: true })
  writeFileSync(path('.claude/skills/way-build/SKILL.md'), 'custom')
  rmSync(path('.claude/skills/polish-design'), { recursive: true })

  const result = run('upgrade', 'claude')
  const files = Object.keys(manifest().files)

  assert.equal(result.status, 1)
  assert.match(result.stdout, /Removed obsolete \.claude\/skills\/way-review\/SKILL\.md/u)
  assert.match(result.stdout, /Missing \.claude\/skills\/polish-design/u)
  assert.match(result.stderr, /way-build\/SKILL\.md was modified after Way installed it; Way 0\.4\.0 no longer ships it/u)
  assert.ok(!existsSync(path('.claude/skills/way-review')))
  assert.equal(readFileSync(path('.claude/skills/way-build/SKILL.md'), 'utf8'), 'custom')
  assert.ok(files.some(file => file.includes('/way-build/')))
  assert.ok(!files.some(file => file.includes('/way-review/') || file.includes('/polish-design/')))
})

test('legacy installs adopt identical files and explain conflicts', t => {
  const { project } = setup(t)
  const { run, path, manifest } = project()

  run('codex', 'way-review')
  run('codex', 'way-build')
  rmSync(path('.way'), { recursive: true })
  writeFileSync(path('.agents/skills/way-build/SKILL.md'), 'old release')

  const preview = run('upgrade', '--dry-run')

  assert.equal(preview.status, 1)
  assert.match(preview.stdout, /legacy install/u)
  assert.match(preview.stdout, /Would track unchanged \.agents\/skills\/way-review\/SKILL\.md/u)
  assert.match(preview.stderr, /installed without a manifest\. To upgrade it, save your edits, remove \.agents\/skills\/way-build and run `way codex way-build`/u)
  assert.ok(!existsSync(path('.way')))
  assert.equal(run('upgrade').status, 1)

  const files = Object.keys(manifest().files)

  assert.ok(files.includes('.agents/skills/way-review/SKILL.md'))
  assert.ok(!files.some(file => file.includes('/way-build/')))
  assert.equal(readFileSync(path('.agents/skills/way-build/SKILL.md'), 'utf8'), 'old release')
})

test('unsafe manifests stop every command before it writes', t => {
  const { sandbox, project } = setup(t)
  const { run, path } = project()

  mkdirSync(path('.way'))
  writeFileSync(path('.way/manifest.json'), JSON.stringify({
    schema: 1, files: { '../outside.md': { sha256: 'a'.repeat(64), kind: 'starter' } }
  }))

  for (const args of [['codex'], ['upgrade'], ['init', 'library']]) {
    const result = run(...args)

    assert.equal(result.status, 1)
    assert.match(result.stderr, /Invalid \.way\/manifest\.json entry: \.\.\/outside\.md/u)
  }

  assert.deepEqual(readdirSync(path('.')), ['.way'])
  rmSync(path('.way'), { recursive: true })
  symlinkSync(sandbox, path('.way'), 'dir')
  assert.equal(run('codex').status, 1)
  assert.ok(!existsSync(path('.agents')))
})

test('upgrade updates unmodified templates and releases customized ones', t => {
  const { pkg, project } = setup(t)
  const { run, read, path, manifest } = project()

  run('codex')
  appendFileSync(join(pkg, 'AGENTS.md'), '- New rule.\n')
  assert.equal(run('upgrade', 'codex', 'way-review').status, 0)
  assert.doesNotMatch(read('AGENTS.md'), /New rule/u)
  assert.match(run('upgrade').stdout, /Updated AGENTS\.md/u)
  assert.match(read('AGENTS.md'), /New rule/u)
  writeFileSync(path('AGENTS.md'), 'mine')
  appendFileSync(join(pkg, 'AGENTS.md'), '- Another rule.\n')

  const result = run('upgrade')

  assert.equal(result.status, 0)
  assert.match(result.stdout, /Kept your customized AGENTS\.md/u)
  assert.equal(read('AGENTS.md'), 'mine')
  assert.equal(manifest().files['AGENTS.md'], undefined)
  assert.match(run('upgrade').stdout, /up to date/u)
})

test('init writes distinct starters with matching skills for each project type', t => {
  const { project } = setup(t)
  const agents = new Set()
  const claude = new Set()
  const special = {
    library: ['.changeset/config.json', '.claude/skills/way-release/SKILL.md'],
    website: ['.agents/skills/polish-design/SKILL.md', '.claude/skills/check-the-app/SKILL.md'],
    service: ['.dev.vars.example', '.claude/skills/cloudflare-worker-d1/SKILL.md'],
    native: ['.agents/skills/ios-simulator-check/SKILL.md', '.claude/skills/store-release/SKILL.md']
  }

  for (const [type, files] of Object.entries(special)) {
    const { run, read, path, manifest } = project(type)
    const result = run('init', type)

    assert.equal(result.status, 0, result.stderr)
    assert.match(result.stdout, /Next steps for this/u)
    assert.match(read('CLAUDE.md'), /^# Claude Code guide\n\n@AGENTS\.md\n/u)
    assert.notEqual(read('AGENTS.md'), read('CLAUDE.md'))
    assert.match(read('quality.yml'), /^extends: "@santi020k\/way"$/mu)
    assert.ok(existsSync(path('.editorconfig')) && existsSync(path('.gitignore')))

    for (const file of [...files, '.agents/skills/way-build/SKILL.md', '.claude/skills/way-review/SKILL.md'])
      assert.ok(existsSync(path(file)), `${type}: ${file}`)

    const data = manifest()

    assert.equal(data.starter, type)
    assert.equal(data.files['AGENTS.md'].kind, 'starter')
    assert.deepEqual(data.skills.codex, data.skills.claude)
    agents.add(read('AGENTS.md'))
    claude.add(read('CLAUDE.md'))
  }

  assert.equal(agents.size, 4)
  assert.equal(claude.size, 4)
  assert.ok(JSON.parse(readFileSync(join(project('library').directory, '.changeset/config.json'), 'utf8')).baseBranch)
})

test('init keeps existing files, guides adoption and previews dry runs', t => {
  const { project } = setup(t)
  const { run, read, path, manifest } = project()

  writeFileSync(path('AGENTS.md'), 'mine')
  writeFileSync(path('quality.yml'), 'version: 1\n')

  const preview = run('init', 'library', '--dry-run')

  assert.equal(preview.status, 0)
  assert.match(preview.stdout, /Would add CLAUDE\.md/u)
  assert.deepEqual(readdirSync(path('.')).sort(), ['AGENTS.md', 'quality.yml'])

  const result = run('init', 'library')

  assert.equal(result.status, 0)
  assert.match(result.stdout, /Skipped existing AGENTS\.md/u)
  assert.match(result.stdout, /init library --print AGENTS\.md/u)
  assert.match(result.stdout, /config simplify --extends @santi020k\/way@1 --compact/u)
  assert.equal(read('AGENTS.md'), 'mine')
  assert.equal(read('quality.yml'), 'version: 1\n')
  assert.equal(manifest().files['AGENTS.md'], undefined)
  assert.match(run('init', 'library', '--print', 'AGENTS.md').stdout, /^# Library guide/u)
  assert.doesNotMatch(run('init', 'library').stdout, /Added/u)
  assert.equal(run('init', 'mobile').status, 1)
  assert.equal(run('init', 'native').status, 1)
  assert.equal(manifest().starter, 'library')
  assert.equal(run('init', 'library', '--print').status, 1)

  const upgraded = project('upgraded')

  upgraded.run('codex')
  assert.match(upgraded.run('init', 'website').stdout, /Replaced unmodified AGENTS\.md/u)
  assert.match(upgraded.read('AGENTS.md'), /^# Website guide/u)
  appendFileSync(upgraded.path('AGENTS.md'), 'local note\n')
  assert.equal(upgraded.run('upgrade').status, 0)
  assert.match(upgraded.read('AGENTS.md'), /local note/u)
})

test('doctor is loaded on demand with its arguments', t => {
  const { pkg, project } = setup(t)
  const { run } = project()
  const missing = run('doctor')

  assert.equal(missing.status, 1)
  assert.match(missing.stderr, /not available/u)
  assert.equal(run('list').status, 0)
  writeFileSync(join(pkg, 'doctor.mjs'), 'export const runDoctor = async args => { process.stdout.write(JSON.stringify(args)) }\n')
  assert.equal(run('doctor', '--json').stdout, '["--json"]')
})
