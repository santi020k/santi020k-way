import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

import { parse } from 'yaml'

const workflow = parse(readFileSync(new URL('../../.github/workflows/check.yml', import.meta.url), 'utf8'))
const manifest = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'))

await test('CI checks the repository before installing Chromium', () => {
  const { repository, browser } = workflow.jobs

  assert.deepEqual(browser.needs, ['plan', 'repository'])

  assert.equal(repository.needs, 'plan')
  assert.deepEqual(repository.steps.slice(-3).map(step => step.run), [
    'pnpm check:fast', 'pnpm ci:code', 'pnpm check:build && pnpm package:release'
  ])
  assert.equal(repository.steps.at(-1).if, undefined)
  assert.equal(repository.steps.at(-3).if, undefined)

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

    const main = "github.ref == 'refs/heads/main'"

    assert.equal(consumer.jobs[job].if, job === 'release' ?
      `${main} && github.repository == 'santi020k/santi020k-way'` : main)
  }
})

await test('only the npm job can request a publishing identity after release', () => {
  const releaseWorkflow = parse(readFileSync(new URL('../../.github/workflows/release.yml', import.meta.url), 'utf8'))
  const { release, npm } = releaseWorkflow.jobs

  assert.deepEqual(Object.keys(releaseWorkflow.on), ['workflow_dispatch'])
  assert.deepEqual(release.permissions, { contents: 'write' })
  assert.equal(npm.needs, 'release')
  assert.equal(npm.environment, 'release')
  assert.deepEqual(npm.permissions, { contents: 'read', 'id-token': 'write' })
  assert.equal(release.outputs.installer, '${{ steps.github.outputs.installer }}')
  assert.equal(npm.steps.at(-1).env.INSTALLER_SHA256, '${{ needs.release.outputs.installer }}')
  assert.equal(npm.steps.at(-1).run, 'node scripts/publish-npm.mjs')
})

await test('npm recovery is opt-in and skips every GitHub release and marketplace write', () => {
  const releaseWorkflow = parse(readFileSync(new URL('../../.github/workflows/release.yml', import.meta.url), 'utf8'))
  const { release, npm } = releaseWorkflow.jobs
  const input = releaseWorkflow.on.workflow_dispatch.inputs.recover_npm

  assert.equal(input.type, 'boolean')
  assert.equal(input.default, false)

  const guarded = release.steps.filter(step => /publish-release|marketplace-tag/u.test(step.run ?? ''))

  assert.equal(guarded.length, 2)

  for (const step of guarded) assert.equal(step.if, '${{ !inputs.recover_npm }}')

  assert.equal(npm.steps[0].with['fetch-depth'], 0)
  assert.equal(npm.steps[0].with['persist-credentials'], false)
  assert.equal(npm.steps.at(-1).env.RECOVER_NPM, "${{ inputs.recover_npm && 'true' || 'false' }}")
  assert.ok(npm.steps.every(step => !step.if), 'npm verification runs for releases and recoveries')
})
