import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

import { parse } from 'yaml'

const workflow = parse(readFileSync(new URL('../../.github/workflows/check.yml', import.meta.url), 'utf8'))
const manifest = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'))

await test('CI checks the repository before installing Chromium', () => {
  const { repository, browser } = workflow.jobs

  assert.deepEqual(browser.needs, ['plan', 'repository'])

  assert.equal(repository.steps.at(-1).run, 'pnpm ci:repository')

  assert.equal(manifest.scripts['ci:repository'], 'pnpm check && pnpm package:release')

  const install = browser.steps.findIndex(step => step.with?.['playwright-browsers'] === 'chromium')
  const run = browser.steps.findIndex(step => step.run === 'pnpm ci:browser')

  assert.ok(install >= 0 && install < run)

  assert.ok(manifest.scripts['ci:browser'].endsWith('&& pnpm test:browser'))

  for (const job of [repository, browser]) {
    assert.notEqual(job['continue-on-error'], true)

    for (const step of job.steps)
      assert.notEqual(step['continue-on-error'], true)
  }

  assert.equal(browser.steps.at(-1).if, 'always()', 'failure diagnostics must remain available')
})

await test('deployment and publication require the full reusable validation workflow', () => {
  for (const [file, job] of [['deploy-website.yml', 'deploy'], ['release.yml', 'release']]) {
    const consumer = parse(readFileSync(new URL(`../../.github/workflows/${file}`, import.meta.url), 'utf8'))

    assert.equal(consumer.jobs.validate.uses, './.github/workflows/check.yml')

    assert.equal(consumer.jobs[job].needs, 'validate')

    assert.equal(consumer.jobs[job].if, 'github.ref == \'refs/heads/main\'')
  }
})
