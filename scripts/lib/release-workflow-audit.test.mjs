import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const fixture = async t => {
  const root = await mkdtemp(join(tmpdir(), 'way-release-audit-'))

  t.after(() => rm(root, { recursive: true, force: true }))

  await symlink(fileURLToPath(new URL('../../node_modules/', import.meta.url)), join(root, 'node_modules'), 'dir')

  const scripts = join(root, 'way', 'scripts')
  const script = join(scripts, 'audit-release-workflows.mjs')
  const repository = join(root, 'example')
  const workflows = join(repository, '.github', 'workflows')

  await mkdir(join(scripts, 'lib'), { recursive: true })

  await cp(new URL('../audit-release-workflows.mjs', import.meta.url), script)

  for (const name of ['release-families.mjs', 'changesets-audit.mjs'])
    await cp(new URL(name, import.meta.url), join(scripts, 'lib', name))

  await mkdir(join(repository, '.git'), { recursive: true })

  await mkdir(workflows, { recursive: true })

  return { script, repository, workflows }
}

test('release audit requires an actual version command rather than a Node version setting', async t => {
  const { script, workflows } = await fixture(t)

  for (const [versionLine, expectedStatus] of [
    ['', 1],
    ['          # version: pnpm changeset version', 1],
    ['          version: ""', 1],
    ['          version: pnpm changeset version', 0],
    ['          version-script: pnpm changeset version', 1],
    ['        with: { version: pnpm changeset version }', 0]
  ]) {
    await writeFile(join(workflows, 'release.yml'), [
      'name: Release',
      'on: workflow_dispatch',
      'permissions:',
      '  pull-requests: write',
      'jobs:',
      '  release:',
      '    runs-on: ubuntu-latest',
      '    steps:',
      '      - uses: actions/setup-node@v6',
      '        with:',
      '          node-version: 22',
      '      - uses: pnpm/action-setup@v6',
      '        with: { version: 10 }',
      '      - uses: changesets/action@v1',
      ...(versionLine.startsWith('        with:') ? [versionLine] : ['        with:', versionLine]),
      '        env:',
      '          GITHUB_TOKEN: ${{ github.token }}'
    ].join('\n'))

    const result = spawnSync(process.execPath, [script, '--check'], { encoding: 'utf8' })

    assert.equal(result.status, expectedStatus, `${versionLine}\n${result.stdout}\n${result.stderr}`)

    if (expectedStatus === 1) assert.match(result.stdout, /version command/u)
    else assert.match(result.stdout, /example.*none/u)

    if (expectedStatus === 0) {
      const secondStep = '\n      - uses: changesets/action@v1\n        env:\n          GITHUB_TOKEN: ${{ github.token }}'
      const path = join(workflows, 'release.yml')

      await writeFile(path, `${await readFile(path, 'utf8')}${secondStep}`)

      const missing = spawnSync(process.execPath, [script, '--check'], { encoding: 'utf8' })

      assert.equal(missing.status, 1, 'Every Changesets action needs its own version command')

      assert.match(missing.stdout, /version command/u)
    }
  }
})

const validWorkflow = `
on: [push, workflow_dispatch]
permissions:
  pull-requests: write
concurrency:
  group: release
  cancel-in-progress: false
jobs:
  release:
    runs-on: ubuntu-latest
    steps:
      - uses: changesets/action@v1
        with:
          version: pnpm changeset version
          publish: pnpm release
        env:
          GITHUB_TOKEN: \${{ github.token }}
`

for (const [name, workflow, issue] of [
  ['commented permissions', validWorkflow.replace('  pull-requests: write', '  contents: read\n  # pull-requests: write'), 'release PR permission'],
  ['job permission override', validWorkflow.replace('    runs-on:', '    permissions: { contents: read }\n    runs-on:'), 'release PR permission'],
  ['commented token', validWorkflow.replace('          GITHUB_TOKEN:', '          # GITHUB_TOKEN:'), 'documented automation token'],
  ['unrelated token', validWorkflow.replace('        env:', '      - name: unrelated\n        env:'), 'documented automation token'],
  ['commented concurrency', validWorkflow.replace('  cancel-in-progress: false', '  cancel-in-progress: true # cancel-in-progress: false'), 'non-cancelling publish concurrency'],
  ['cancelling parent with safe job concurrency', validWorkflow.replace('  cancel-in-progress: false', '  cancel-in-progress: true').replace('    runs-on:', '    concurrency: { group: job-release, cancel-in-progress: false }\n    runs-on:'), 'non-cancelling publish concurrency'],
  ['missing concurrency group', validWorkflow.replace('  group: release\n', ''), 'non-cancelling publish concurrency'],
  ['flow push trigger without retry', validWorkflow.replace('on: [push, workflow_dispatch]', 'on: { push: { branches: [main] } } # workflow_dispatch'), 'manual publish retry'],
  ['scalar push trigger without retry', validWorkflow.replace('on: [push, workflow_dispatch]', 'on: push'), 'manual publish retry']
]) {
  test(`release audit rejects ${name}`, async t => {
    const { script, workflows } = await fixture(t)

    await writeFile(join(workflows, 'release.yml'), workflow)

    const result = spawnSync(process.execPath, [script, '--check'], { encoding: 'utf8' })

    assert.equal(result.status, 1, result.stdout + result.stderr)

    assert.ok(result.stdout.includes(issue), result.stdout)
  })
}

test('documented token names are required on the Changesets action itself', async t => {
  const { script, repository, workflows } = await fixture(t)

  await writeFile(join(repository, '.env.example'), 'PA_TOKEN=\n')

  for (const [token, expectedStatus] of [
    ['secrets.PA_TOKEN || github.token', 0],
    ['secrets.PA_TOKEN||github.token', 0],
    ['github.token', 1],
    ['secrets.CHANGESETS_TOKEN || github.token', 1]
  ]) {
    await writeFile(join(workflows, 'release.yml'), validWorkflow.replace('github.token', token))

    const result = spawnSync(process.execPath, [script, '--check'], { encoding: 'utf8' })

    assert.equal(result.status, expectedStatus, result.stdout + result.stderr)

    if (expectedStatus === 1) assert.match(result.stdout, /documented automation token/u)
  }
})

test('a step token override cannot borrow the workflow token', async t => {
  const { script, workflows } = await fixture(t)

  const workflow = validWorkflow.replace('permissions:', 'env: { GITHUB_TOKEN: "${{ github.token }}" }\npermissions:')
    .replace('          GITHUB_TOKEN: ${{ github.token }}', '          GITHUB_TOKEN: ""')

  await writeFile(join(workflows, 'release.yml'), workflow)

  const result = spawnSync(process.execPath, [script, '--check'], { encoding: 'utf8' })

  assert.equal(result.status, 1, result.stdout + result.stderr)

  assert.match(result.stdout, /documented automation token/u)
})

test('separate workflows cannot supply a missing action safeguard', async t => {
  const { script, workflows } = await fixture(t)

  await writeFile(join(workflows, 'safe.yml'), validWorkflow)

  await writeFile(join(workflows, 'unsafe.yml'), validWorkflow.replace('  pull-requests: write', '  contents: read'))

  const result = spawnSync(process.execPath, [script, '--check'], { encoding: 'utf8' })

  assert.equal(result.status, 1, result.stdout + result.stderr)

  assert.match(result.stdout, /release PR permission/u)
})

for (const [name, workflow] of [
  ['optional default token', validWorkflow.replace('github.token', 'secrets.CHANGESETS_TOKEN || github.token')],
  ['bracket-notation token', validWorkflow.replace('github.token', 'secrets[\'CHANGESETS_TOKEN\'] || github.token')],
  ['empty legacy token with input fallback', validWorkflow.replace('GITHUB_TOKEN: ${{ github.token }}', 'GITHUB_TOKEN: ""').replace('        with:', '        with:\n          github-token: ${{ github.token }}')],
  ['inherited token', validWorkflow.replace('        env:\n          GITHUB_TOKEN: ${{ github.token }}', '').replace('permissions:', 'env: { GITHUB_TOKEN: "${{ github.token }}" }\npermissions:')],
  ['job permission and concurrency', validWorkflow.replace('permissions:\n  pull-requests: write\nconcurrency:\n  group: release\n  cancel-in-progress: false\n', '').replace('    runs-on:', '    permissions: { pull-requests: write }\n    concurrency: { group: release, cancel-in-progress: false }\n    runs-on:')],
  ['default non-cancelling concurrency', validWorkflow.replace('  cancel-in-progress: false\n', '')],
  ['string concurrency group', validWorkflow.replace('concurrency:\n  group: release\n  cancel-in-progress: false', 'concurrency: release')]
]) {
  test(`release audit accepts ${name}`, async t => {
    const { script, workflows } = await fixture(t)

    await writeFile(join(workflows, 'release.yml'), workflow)

    const result = spawnSync(process.execPath, [script, '--check'], { encoding: 'utf8' })

    assert.equal(result.status, 0, result.stdout + result.stderr)
  })
}

test('current Changesets input names keep the same publishing safeguards', async t => {
  const { script, workflows } = await fixture(t)

  const workflow = validWorkflow.replace('changesets/action@v1', 'changesets/action@v2')
    .replace('          version:', '          version-script:')
    .replace('          publish:', '          publish-script:')
    .replace('        env:\n          GITHUB_TOKEN:', '          github-token:')

  for (const [content, expectedStatus] of [
    [workflow, 0],
    [workflow.replace('          version-script:', '          version:'), 1],
    [workflow.replace('  cancel-in-progress: false', '  cancel-in-progress: true'), 1],
    [workflow.replace('on: [push, workflow_dispatch]', 'on: push'), 1]
  ]) {
    await writeFile(join(workflows, 'release.yml'), content)

    const result = spawnSync(process.execPath, [script, '--check'], { encoding: 'utf8' })

    assert.equal(result.status, expectedStatus, result.stdout + result.stderr)
  }
})

test('Changesets v2 rejects conflicting tokens while v1 keeps environment precedence', async t => {
  const { script, workflows } = await fixture(t)

  for (const [version, input, expectedStatus] of [
    ['v1', '${{ secrets.UNRELATED_TOKEN }}', 0],
    ['v2', '${{ secrets.UNRELATED_TOKEN }}', 1],
    ['v2', '${{ github.token }}', 0]
  ]) {
    let workflow = validWorkflow.replace('changesets/action@v1', `changesets/action@${version}`)
      .replace('        with:', `        with:\n          github-token: ${input}`)

    if (version === 'v2') workflow = workflow.replace('          version:', '          version-script:').replace('          publish:', '          publish-script:')

    await writeFile(join(workflows, 'release.yml'), workflow)

    const result = spawnSync(process.execPath, [script, '--check'], { encoding: 'utf8' })

    assert.equal(result.status, expectedStatus, result.stdout + result.stderr)

    if (expectedStatus === 1) assert.match(result.stdout, /documented automation token/u)
  }
})
