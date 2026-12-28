import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const script = fileURLToPath(new URL('../link.mjs', import.meta.url))

test('links every tool, keeps existing files and undoes only its own work', t => {
  const home = mkdtempSync(path.join(tmpdir(), 'way-link-'))

  t.after(() => rmSync(home, { recursive: true, force: true }))

  const env = { ...process.env, HOME: home, GIT_CONFIG_GLOBAL: path.join(home, '.gitconfig') }
  const link = (...args) => spawnSync(process.execPath, [script, ...args], { env, encoding: 'utf8' })

  mkdirSync(path.join(home, '.codex'))

  writeFileSync(path.join(home, '.codex/AGENTS.md'), 'mine')

  const first = link()

  assert.equal(first.status, 1)

  assert.match(first.stderr, /Skipped ~\/\.codex\/AGENTS\.md/u)

  assert.equal(readFileSync(path.join(home, '.codex/AGENTS.md'), 'utf8'), 'mine')

  for (const file of ['.claude/CLAUDE.md', '.config/zed/AGENTS.md', '.gemini/config/AGENTS.md'])
    assert.match(readFileSync(path.join(home, file), 'utf8'), /One release branch/u)

  for (const folder of ['.claude', '.agents', '.gemini/config'])
    assert.match(readFileSync(path.join(home, folder, 'skills/merge-into-release/SKILL.md'), 'utf8'), /name: merge-into-release/u)

  assert.match(readFileSync(path.join(home, '.gitconfig'), 'utf8'), /git-task\.mjs/u)

  assert.match(spawnSync('git', ['task', '--help-me'], { env, encoding: 'utf8', cwd: home }).stderr, /inside a repository|Unknown command/u)

  link()

  link('--remove')

  assert.ok(!existsSync(path.join(home, '.claude/CLAUDE.md')))

  assert.ok(!existsSync(path.join(home, '.agents/skills/merge-into-release')))

  assert.doesNotMatch(readFileSync(path.join(home, '.gitconfig'), 'utf8'), /git-task/u)

  assert.equal(readFileSync(path.join(home, '.codex/AGENTS.md'), 'utf8'), 'mine')
})

test('replaces links from a recorded older checkout, never unrelated links with the same suffix', t => {
  const home = mkdtempSync(path.join(tmpdir(), 'way-link-'))

  t.after(() => rmSync(home, { recursive: true, force: true }))

  const env = { ...process.env, HOME: home, GIT_CONFIG_GLOBAL: path.join(home, '.gitconfig') }
  const link = (...args) => spawnSync(process.execPath, [script, ...args], { env, encoding: 'utf8' })
  const older = path.join(home, 'old-way')
  const unrelated = path.join(home, 'other-project/instructions/AGENTS.md')

  writeFileSync(path.join(home, '.gitconfig'), `[alias]\n\ttask = "!node \\"${older}/skills/merge-into-release/scripts/git-task.mjs\\""\n`)

  mkdirSync(path.join(home, '.codex'))

  mkdirSync(path.join(home, '.config/zed'), { recursive: true })

  symlinkSync(unrelated, path.join(home, '.codex/AGENTS.md'))

  symlinkSync(path.join(older, 'instructions/AGENTS.md'), path.join(home, '.config/zed/AGENTS.md'))

  const first = link()

  assert.equal(first.status, 1)

  assert.match(first.stderr, /Skipped ~\/\.codex\/AGENTS\.md/u)

  assert.equal(readlinkSync(path.join(home, '.codex/AGENTS.md')), unrelated)

  assert.match(readFileSync(path.join(home, '.config/zed/AGENTS.md'), 'utf8'), /One release branch/u)

  link('--remove')

  assert.equal(readlinkSync(path.join(home, '.codex/AGENTS.md')), unrelated)

  assert.ok(!existsSync(path.join(home, '.config/zed/AGENTS.md')))
})

test('preserves a different git task alias with the same script name', t => {
  const home = mkdtempSync(path.join(tmpdir(), 'way-alias-'))

  t.after(() => rmSync(home, { recursive: true, force: true }))

  const config = path.join(home, '.gitconfig')
  const env = { ...process.env, HOME: home, GIT_CONFIG_GLOBAL: config }
  const contents = '[alias]\n  task = !node /other/git-task.mjs\n'

  writeFileSync(config, contents)

  for (const args of [[], ['--remove']]) {
    const result = spawnSync(process.execPath, [script, ...args], { env, encoding: 'utf8' })

    assert.equal(result.status, 1)

    assert.match(result.stderr, /another alias/u)

    assert.equal(readFileSync(config, 'utf8'), contents)
  }
})
