import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { updateGuards } from './guard-install.mjs'

const root = fileURLToPath(new URL('../../', import.meta.url))
const script = name => path.join(root, name)

const fixture = t => {
  const folder = mkdtempSync(path.join(tmpdir(), 'agent-check-'))

  t.after(() => rmSync(folder, { recursive: true, force: true }))

  return folder
}

const guardStatus = env => spawnSync(process.execPath, [script('templates/guard-live.mjs'), 'demo/site:deploy'], { env }).status

test('live operations require a hosted job or an approval for the exact action', () => {
  assert.equal(guardStatus({}), 1)

  assert.equal(guardStatus({ CI: 'true' }), 1)

  assert.equal(guardStatus({ APPROVED_LIVE_ACTION: 'demo/api:deploy' }), 1)

  assert.equal(guardStatus({ APPROVED_LIVE_ACTION: 'demo/site:deploy' }), 0)

  assert.equal(guardStatus({ GITHUB_ACTIONS: 'true', GITHUB_RUN_ID: '123' }), 0)

  assert.equal(guardStatus({ CF_PAGES: '1' }), 0)
})

test('the command hook distinguishes direct operations from inspection and dry runs', () => {
  const check = (command, cwd = root) => {
    const input = JSON.stringify({ cwd, ['tool_input']: { command } })
    const result = spawnSync(process.execPath, [script('hooks/live-command.mjs')], { encoding: 'utf8', input })

    assert.equal(result.status, 0, result.stderr)

    return result.stdout ? JSON.parse(result.stdout).hookSpecificOutput.permissionDecision : ''
  }

  for (const command of [
    'pnpm exec wrangler pages deploy dist',
    'wrangler d1 migrations apply DB --remote',
    'git commit --no-verify',
    'pnpm test && npm publish',
    'wrangler deploy --dry-run; quality deploy run'
  ]) assert.equal(check(command), 'deny')

  assert.equal(check('pnpm exec wrangler deploy --dry-run'), '')

  assert.equal(check('wrangler d1 migrations apply DB --local'), '')

  assert.equal(check('rg "npm publish" README.md'), '')

  assert.equal(check('npm publish', tmpdir()), '')
})

test('installing twice and removing leaves unrelated hooks and settings alone', t => {
  const home = fixture(t)
  const entry = { matcher: 'Edit', hooks: [{ type: 'command', command: 'existing' }] }
  const file = path.join(home, '.claude/settings.json')
  const original = { unrelated: 42, hooks: { PreToolUse: [entry] } }
  const read = () => JSON.parse(readFileSync(file, 'utf8'))

  mkdirSync(path.dirname(file))

  writeFileSync(file, JSON.stringify(original))

  updateGuards(home, root, false)

  updateGuards(home, root, false)

  assert.equal(read().hooks.PreToolUse.length, 2)

  updateGuards(home, root, true)

  assert.deepEqual(read(), original)
})

test('relinking guards after a move replaces the previous checkout hook only', t => {
  const home = fixture(t)
  const moved = path.join(home, 'old-checkout')
  const entry = { matcher: 'Edit', hooks: [{ type: 'command', command: 'existing' }] }
  const file = path.join(home, '.claude/settings.json')
  const original = { unrelated: 42, hooks: { PreToolUse: [entry] } }
  const read = () => JSON.parse(readFileSync(file, 'utf8'))
  const commands = () => read().hooks.PreToolUse.map(item => item.hooks[0].command)

  mkdirSync(path.dirname(file))

  writeFileSync(file, JSON.stringify(original))

  updateGuards(home, moved, false)

  updateGuards(home, root, false, [moved])

  assert.deepEqual(commands(), ['existing', `node '${path.join(root, 'hooks/live-command.mjs')}'`])

  updateGuards(home, moved, false)

  updateGuards(home, root, true, [moved])

  assert.deepEqual(read(), original)
})

test('inventory skips aliases and flags port conflicts and missing imports', t => {
  const folder = fixture(t)

  for (const name of ['a', 'b']) {
    const repo = path.join(folder, name)

    mkdirSync(path.join(repo, '.git'), { recursive: true })

    mkdirSync(path.join(repo, '.agents'))

    writeFileSync(path.join(repo, 'AGENTS.md'), 'Test')

    writeFileSync(path.join(repo, 'CLAUDE.md'), name === 'a' ? '@AGENTS.md' : 'Read AGENTS.md')

    writeFileSync(path.join(repo, '.agents/launch.json'), JSON.stringify({ configurations: [{ port: 4321 }] }))
  }

  symlinkSync(path.join(folder, 'a'), path.join(folder, 'alias'), 'junction')

  const inventory = script('skills/work-across-projects/scripts/inventory.mjs')

  const result = spawnSync(process.execPath, [inventory, folder], {
    encoding: 'utf8',
    env: { ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: path.join(folder, 'gitconfig') }
  })

  assert.equal(result.status, 1)

  const projects = JSON.parse(result.stdout).sort((a, b) => a.project.localeCompare(b.project))

  assert.equal(projects.length, 2)

  assert.ok(projects[1].problems.includes('Missing Claude import'))

  assert.match(projects.flatMap(project => project.problems).join(' '), /Port 4321/u)
})

test('inventory checks the selected release without disturbing a different checkout', t => {
  const folder = fixture(t)
  const cwd = path.join(folder, 'app')
  const env = { ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: path.join(folder, 'gitconfig') }

  const git = (...args) => {
    const result = spawnSync('git', args, { cwd, env, encoding: 'utf8' })

    assert.equal(result.status, 0, result.stderr)

    return result.stdout.trim()
  }

  mkdirSync(cwd)

  git('init', '-b', 'feat/local')

  git('config', 'alias.task', `!node "${script('skills/merge-into-release/scripts/git-task.mjs')}"`)

  mkdirSync(path.join(cwd, '.agents'))

  mkdirSync(path.join(cwd, '.github'))

  writeFileSync(path.join(cwd, 'AGENTS.md'), 'Test')

  writeFileSync(path.join(cwd, 'quality.yml'), 'version: 1')

  writeFileSync(path.join(cwd, 'package.json'), '{}')

  writeFileSync(path.join(cwd, '.agents/launch.json'), JSON.stringify({ configurations: [{ port: 4321 }] }))

  writeFileSync(path.join(cwd, '.github/PULL_REQUEST_TEMPLATE.md'), 'Checks')

  git('add', '.')

  git('-c', 'user.name=Fixture', '-c', 'user.email=test@example.org', 'commit', '-m', 'test: initial profiles')

  git('branch', 'release/v1.0.0')

  git('rm', '.agents/launch.json', '.github/PULL_REQUEST_TEMPLATE.md')

  git('-c', 'user.name=Fixture', '-c', 'user.email=test@example.org', 'commit', '-m', 'test: divergent checkout')

  writeFileSync(path.join(cwd, 'AGENTS.md'), 'Local edits')

  const inventory = script('skills/work-across-projects/scripts/inventory.mjs')
  const result = spawnSync(process.execPath, [inventory, '--stack', folder], { env, encoding: 'utf8' })
  const [project] = JSON.parse(result.stdout)

  assert.equal(result.status, 1)

  assert.equal(project.checkout, 'feat/local')

  assert.equal(project.release, 'release/v1.0.0')

  assert.equal(project.tip, git('rev-parse', '--short', 'release/v1.0.0'))

  assert.equal(project.status, 'review')

  assert.equal(project.stack, 'skipped')

  assert.deepEqual(project.problems, [])

  assert.equal(git('branch', '--show-current'), 'feat/local')

  assert.equal(readFileSync(path.join(cwd, 'AGENTS.md'), 'utf8'), 'Local edits')
})
