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

  for (const [id, { node }] of Object.entries(config.jobs)) {
    const { command, args } = graph.nodes[node]

    assert.deepEqual([command, ...args], ['pnpm', 'run', `ci:${id}`])

    assert.ok(jobs[id].steps.some(step => step.run === `pnpm ci:${id}`))
  }
})
