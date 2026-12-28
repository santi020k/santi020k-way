import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

import { parse } from 'yaml'

const read = path => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')
const config = JSON.parse(read('.github/incremental-ci.json'))
const graph = JSON.parse(read(config.impact))
const workflow = parse(read(`.github/workflows/${config.workflow}`))
const { jobs } = workflow

test('every catalog source invalidates the website build', () => {
  for (const { source } of JSON.parse(read('standards/catalog.json')))
    assert.ok(graph.global_inputs.some(input => input.endsWith('/') ? source.startsWith(input) : source === input), source)
})

test('the required check gates fresh archives and selected browser checks', () => {
  assert.equal(graph.nodes.repository.always, true)

  assert.equal(jobs.repository.if, undefined)

  assert.equal(jobs.browser.if, 'fromJSON(needs.plan.outputs.jobs).browser')

  assert.equal(jobs.check.if, 'always()')

  assert.deepEqual(jobs.check.needs, ['plan', ...Object.keys(config.jobs)])

  assert.equal(jobs.check.steps[0].uses, jobs.plan.steps.at(-1).uses)

  assert.deepEqual(jobs.check.steps[0].with, { command: 'gate', needs: '${{ toJSON(needs) }}' })

  assert.equal(config.baseFromRunName, true)
  assert.ok(workflow['run-name'].endsWith('base ${{ github.event.pull_request.base.sha }}'))
  assert.equal(jobs.plan.outputs.steps, '${{ steps.plan.outputs.steps }}')
  assert.equal(jobs.repository.steps.at(-2).if, "toJSON(fromJSON(needs.plan.outputs.steps).repository.code) != 'false'")

  for (const [id, step] of Object.entries(config.jobs.repository.steps)) {
    assert.equal(step.node, id === 'fresh' ? 'repository' : id)
    assert.equal(jobs.repository.steps.filter(item => item.name === step.name).length, 1)
  }

  assert.equal(config.jobs.browser.node, 'browser')
  for (const [id, node] of Object.entries(graph.nodes)) {
    const script = id === 'repository' ? 'fresh' : id
    const flags = id === 'browser' ? ['--workers=1'] : []

    assert.deepEqual([node.command, ...node.args], ['pnpm', 'run', `ci:${script}`, ...flags])
  }
})

test('readiness tracks the pinned toolchain and stable required jobs', () => {
  const policy = JSON.parse(read('quality-readiness.json'))
  const manifest = JSON.parse(read('package.json'))
  const version = manifest.devDependencies['@santi020k/quality']

  assert.equal(read('.quality-version').trim(), version)
  assert.equal(policy.tools.find(tool => tool.name === 'quality').version, version)
  assert.equal(policy.workflow.path, `.github/workflows/${config.workflow}`)
  assert.equal(policy.workflow.name, workflow.name)
  assert.deepEqual(policy.jobs.map(job => job.name), ['repository', 'check'])
  assert.equal(policy.max_evidence_age_hours, config.maxAgeHours ?? 4)

  const pins = Object.values(jobs).flatMap(job => job.steps)
    .map(step => step.uses).filter(action => action?.startsWith('santi020k/quality/'))
    .map(action => action.split('@')[1])

  assert.equal(pins.length, 4)
  // Verify the peeled release tag independently of the workflow's version comments.
  const release = { version: '5.0.0', commit: 'cf8143f33e8117b7e55841585482730824817a73' }

  assert.equal(version, release.version)
  for (const pin of pins) assert.equal(pin, release.commit)
})
