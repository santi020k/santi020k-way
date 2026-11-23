import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

import { findValidationEvidence, isMainPushRun, isPassedGate } from './ci-evidence.mjs'

const sha = 'a'.repeat(40)
const other = 'b'.repeat(40)
// GitHub's REST fields are snake case; entry lists keep the fixtures in the API's own shape.
const record = (...entries) => Object.fromEntries(entries)
const change = (base, ...entries) => ({ ...base, ...record(...entries) })

const run = record(
  ['id', 7], ['head_sha', sha], ['path', '.github/workflows/deploy-website.yml'], ['event', 'push'], ['head_branch', 'main']
)

const gate = record(
  ['name', 'validate / check'], ['head_sha', sha], ['status', 'completed'], ['conclusion', 'success'], ['html_url', 'https://example.test/job']
)

const input = { repository: 'santi020k/santi020k-way', sha, token: 'token' }

const api = (runs, jobs, calls = []) => url => {
  calls.push(url)

  const body = url.includes('/workflows/') ? record(['workflow_runs', runs]) : { jobs }

  return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(body) })
}

await test('only a main push run of the deployment workflow for the same commit qualifies', () => {
  assert.equal(isMainPushRun(run, sha), true)

  for (const override of [
    ['head_sha', other],
    ['event', 'pull_request'],
    ['event', 'workflow_dispatch'],
    ['head_branch', 'release/v1.0.0'],
    ['path', '.github/workflows/release.yml'],
    ['id', '7']
  ]) {
    assert.equal(isMainPushRun(change(run, override), sha), false, override.join('='))
  }

  for (const value of [null, undefined, 'success', {}]) assert.equal(isMainPushRun(value, sha), false)
})

await test('only the completed successful aggregate for the same commit qualifies', () => {
  assert.equal(isPassedGate(gate, sha), true)

  for (const override of [
    [['name', 'validate / validation']],
    [['name', 'deploy']],
    [['head_sha', other]],
    [['status', 'in_progress'], ['conclusion', null]],
    [['conclusion', 'failure']],
    [['conclusion', 'cancelled']],
    [['conclusion', 'skipped']]
  ]) {
    assert.equal(isPassedGate(change(gate, ...override), sha), false, JSON.stringify(override))
  }

  for (const value of [null, undefined, 'success', {}]) assert.equal(isPassedGate(value, sha), false)
})

await test('the lookup reads the latest jobs of matching runs and rejects everything uncertain', async () => {
  const calls = []
  const jobs = [{ ...gate, name: 'deploy', conclusion: 'failure' }, gate]
  const runs = [{ ...run, id: 1, event: 'pull_request' }, run]

  assert.deepEqual(await findValidationEvidence({ ...input, request: api(runs, jobs, calls) }), {
    run: 7,
    url: 'https://example.test/job'
  })

  const actions = 'https://api.github.com/repos/santi020k/santi020k-way/actions'

  assert.deepEqual(calls, [
    `${actions}/workflows/deploy-website.yml/runs?head_sha=${sha}&event=push&branch=main&per_page=100`,
    `${actions}/runs/7/jobs?filter=latest&per_page=100`
  ])

  for (const [listed, runJobs] of [
    [[], [gate]],
    [[change(run, ['head_sha', other])], [gate]],
    [[run], []],
    [[run], [{ ...gate, conclusion: 'failure' }]],
    [[run], [{ ...gate, status: 'queued', conclusion: null }]],
    [undefined, undefined]
  ]) {
    assert.equal(await findValidationEvidence({ ...input, request: api(listed, runJobs) }), null)
  }

  const unreachable = () => assert.fail('incomplete input must not call the API')

  for (const incomplete of [{ repository: undefined }, { sha: 'main' }, { token: '' }, { repository: 'way?x=1' }]) {
    assert.equal(await findValidationEvidence({ ...input, ...incomplete, request: unreachable }), null)
  }

  const denied = () => Promise.resolve({ ok: false, status: 403, json: () => Promise.resolve({}) })

  await assert.rejects(findValidationEvidence({ ...input, request: denied }), /403/u)
})

await test('the command reports untrusted without failing when evidence cannot be confirmed', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'way-ci-evidence-'))
  const output = join(directory, 'output')
  const script = fileURLToPath(new URL('../verify-ci-evidence.mjs', import.meta.url))

  t.after(() => rm(directory, { recursive: true, force: true }))

  for (const env of [{}, { GITHUB_REPOSITORY: 'santi020k/santi020k-way', GITHUB_SHA: 'not-a-sha', GITHUB_TOKEN: 'token' }]) {
    execFileSync(process.execPath, [script], { env: { PATH: process.env.PATH, GITHUB_OUTPUT: output, ...env }, stdio: 'pipe' })
  }

  assert.equal(await readFile(output, 'utf8'), 'trusted=false\ntrusted=false\n')
})

await test('the release publishes only after validation or confirmed evidence', async () => {
  const workflow = await readFile(new URL('../../.github/workflows/release.yml', import.meta.url), 'utf8')

  assert.ok(
    workflow.includes(
      [
        '  validate:',
        '    needs: evidence',
        '    if: ${{ !cancelled() && (inputs.revalidate || needs.evidence.outputs.trusted != \'true\') }}',
        '    uses: ./.github/workflows/check.yml',
        ''
      ].join('\n')
    )
  )

  assert.ok(
    workflow.includes(
      [
        '    needs: [evidence, validate]',
        '    if: >-',
        '      ${{ !cancelled() && github.ref == \'refs/heads/main\' &&',
        '      (needs.validate.result == \'success\' ||',
        '      (needs.validate.result == \'skipped\' && !inputs.revalidate &&',
        '      needs.evidence.result == \'success\' && needs.evidence.outputs.trusted == \'true\')) }}',
        ''
      ].join('\n')
    )
  )
})
