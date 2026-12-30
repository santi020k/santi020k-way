import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { promisify } from 'node:util'

const run = promisify(execFile)
const base = 'a'.repeat(40)
const previous = 'b'.repeat(40)
const head = 'c'.repeat(40)
const repo = { full_name: 'fixture/way' }
const pr = { number: 7, head: { sha: head, ref: 'topic', repo }, base: { sha: base } }

// GitHub can update pull_requests to today's base even for an older workflow run.
test('only an original matching base and readable job history allow reuse', async t => {
  const root = await mkdtemp(join(tmpdir(), 'way-evidence-'))
  const event = join(root, 'event.json')
  const output = join(root, 'outputs')
  const earlier = {
    id: 1, event: 'pull_request', path: '.github/workflows/check.yml',
    head_branch: pr.head.ref, head_repository: repo, head_sha: previous,
    pull_requests: [pr], created_at: new Date().toISOString()
  }
  const success = { head_sha: previous, conclusion: 'success' }
  const jobs = [
    { ...success, name: 'browser' },
    { ...success, name: 'repository', steps: [{ name: 'Check code', conclusion: 'success' }] }
  ]
  const server = createServer((request, response) => {
    const path = request.url.split('?')[0]

    if (path.startsWith('/offline/')) response.writeHead(503).end()
    else if (path.endsWith('/runs')) response.end(JSON.stringify({ workflow_runs: [earlier] }))
    else if (path.endsWith('/jobs')) response.end(JSON.stringify({ jobs, total_count: jobs.length }))
    else if (path.endsWith(`/compare/${previous}...${head}`))
      response.end(JSON.stringify({ status: 'ahead', files: [{ filename: 'README.md' }] }))
    else response.writeHead(503).end()
  })

  t.after(async () => {
    server.close()
    await rm(root, { recursive: true, force: true })
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  await writeFile(event, JSON.stringify({ pull_request: pr }))

  const url = `http://127.0.0.1:${server.address().port}`
  const plan = async (title, endpoint = url, eventName = 'pull_request') => {
    earlier.display_title = title
    await writeFile(output, '')
    await run(process.execPath, ['node_modules/@santi020k/quality/bin/quality.js', 'ci', 'incremental', 'plan'], {
      env: {
        PATH: process.env.PATH, GITHUB_TOKEN: 'fixture', GITHUB_API_URL: endpoint,
        GITHUB_REPOSITORY: repo.full_name, GITHUB_RUN_ID: '2', GITHUB_EVENT_NAME: eventName,
        GITHUB_EVENT_PATH: event, GITHUB_OUTPUT: output
      }
    })

    const line = (await readFile(output, 'utf8')).split('\n').find(item => item.startsWith('selection='))
    const selection = JSON.parse(line.slice('selection='.length))

    assert.equal(selection.version, 1)
    assert.equal(selection.jobs.repository, true)
    assert.equal(selection.steps.repository.fresh, true)
    return [selection.steps.repository.code, selection.jobs.browser]
  }

  const same = `CI · 7 · base ${base}`

  assert.deepEqual(await plan(same), [false, false])
  assert.deepEqual(await plan(`CI · 7 · base ${previous}`), [true, true])
  assert.deepEqual(await plan('no recorded base'), [true, true])
  assert.deepEqual(await plan(same, url, 'workflow_dispatch'), [true, true])
  assert.deepEqual(await plan(same, url, 'push'), [true, true])
  assert.deepEqual(await plan(same, `${url}/offline`), [true, true])
  earlier.pull_requests = [{ ...pr, number: 8 }]
  assert.deepEqual(await plan(same), [true, true])
  earlier.pull_requests = [pr]
  jobs.length = 0
  assert.deepEqual(await plan(same), [true, true])
})

const gate = async (browser, result, repository = 'success', plan = 'success') => {
  const needs = {
    plan: { result: plan, outputs: { jobs: JSON.stringify({ repository: true, browser }) } },
    repository: { result: repository },
    browser: { result }
  }

  await run(process.execPath, ['node_modules/@santi020k/quality/bin/quality.js', 'ci', 'incremental', 'gate'], {
    env: { PATH: process.env.PATH, INCREMENTAL_CI_NEEDS: JSON.stringify(needs) }
  })
}

test('the native gate blocks cancelled plans, failed checks and unexpected skips', async () => {
  await gate(false, 'skipped')
  await gate(true, 'success')
  await assert.rejects(gate(true, 'skipped'))
  await assert.rejects(gate(false, 'skipped', 'failure'))
  await assert.rejects(gate(false, 'skipped', 'success', 'cancelled'))
})

test('the bundled Way preset preserves the workspace checks and hook arguments', async () => {
  const { stdout } = await run(process.execPath, ['node_modules/@santi020k/quality/bin/quality.js', 'config', 'show', '--format', 'json'])
  const { config, extends: preset } = JSON.parse(stdout)

  assert.deepEqual(preset, { preset: '@santi020k/way@1', source: null })
  assert.equal(config.tools.actionlint.required, true)
  assert.equal(config.tasks.pawl.enabled, false)
  for (const tool of ['astro-check', 'santi-og', 'tilde']) assert.equal(config.tools[tool].check, false)

  const { hooks } = config
  assert.equal(hooks['pre-push'].expose_push_range, true)
  assert.deepEqual(config.tasks.code.depends_on, ['fast'])
  assert.deepEqual(config.tasks['workspace-build'].depends_on, ['code'])
  for (const task of ['website', 'artifacts']) assert.deepEqual(config.tasks[task].depends_on, ['workspace-build'])

  const commands = event => hooks[event].steps.map(step => [step.command, ...step.args])

  assert.deepEqual(commands('pre-pull'), [['git', 'diff', '--check', 'HEAD', '--']])
  assert.deepEqual(commands('commit-msg'), [['pnpm', 'exec', 'commitprompt', 'validate', '--input']])
  assert.equal(hooks['commit-msg'].steps[0].pass_hook_args, true)
  for (const event of ['pre-commit', 'pre-push']) assert.deepEqual(commands(event), [['pnpm', 'run', event]])
})
