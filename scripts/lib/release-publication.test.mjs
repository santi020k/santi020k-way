import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { sha256 } from './release-assets.mjs'

const publisher = fileURLToPath(new URL('../publish-release.mjs', import.meta.url))
const commit = 'a'.repeat(40)

const fixture = async (t, releaseStatus, { failOnce = false } = {}) => {
  const root = await mkdtemp(join(tmpdir(), 'way-publication-'))

  t.after(() => rm(root, { recursive: true, force: true }))

  const bin = join(root, 'bin')
  const githubMarker = join(root, 'github-published')
  const preload = join(root, 'fetch.mjs')
  const attempt = join(root, 'failed-attempt')

  await mkdir(bin)

  await mkdir(join(root, 'dist'))

  await writeFile(join(root, 'dist/santi020k-way-0.1.0.tgz'), 'fixture')

  await mkdir(join(root, 'packages/way'), { recursive: true })

  await writeFile(join(root, 'packages/way/package.json'), JSON.stringify({ version: '0.1.0' }))

  const fake = (name, content) => writeFile(
    join(bin, name), `#!${process.execPath}\n${content}\n`, { mode: 0o755 }
  )

  await fake('git', `console.log(process.argv[2] === 'ls-remote' ? '${commit}\\trefs/tags/v0.1.0' : '${commit}')`)

  await fake('gh', `
import { existsSync, writeFileSync } from 'node:fs';
if (${failOnce} && !existsSync(${JSON.stringify(attempt)})) {
  writeFileSync(${JSON.stringify(attempt)}, 'attempted');
  process.exit(1);
}
writeFileSync(${JSON.stringify(githubMarker)}, 'published');
`)

  await writeFile(preload, `
globalThis.fetch = async input => {
  const url = String(input);
  if (url.startsWith('https://api.github.com/repos/test/way/releases/tags/'))
    return Response.json({ assets: [] }, { status: ${releaseStatus} });
  throw new Error('Unexpected network request: ' + url);
};
`)

  const run = () => spawnSync(process.execPath, ['--import', preload, publisher], {
    cwd: root,
    env: {
      ...process.env,
      PATH: bin,
      GITHUB_ACTIONS: 'true',
      GITHUB_REF: 'refs/heads/main',
      GITHUB_SHA: commit,
      GITHUB_REPOSITORY: 'test/way',
      GITHUB_OUTPUT: join(root, 'outputs'),
      GH_TOKEN: 'test-token'
    },
    encoding: 'utf8'
  })

  return { run, githubMarker, outputs: join(root, 'outputs') }
}

test('an incomplete existing GitHub release stops the publication', async t => {
  const { run, githubMarker } = await fixture(t, 200)
  const result = run()

  assert.notEqual(result.status, 0)

  assert.match(result.stderr, /Existing release is incomplete/u)

  await assert.rejects(access(githubMarker), { code: 'ENOENT' })
})

test('a verified absent release publishes to GitHub from the checked commit', async t => {
  const { run, githubMarker, outputs } = await fixture(t, 404)
  const result = run()

  assert.equal(result.status, 0, result.stderr)

  await access(githubMarker)

  assert.match(result.stdout, /Verified immutable release/u)
  assert.equal(await readFile(outputs, 'utf8'), `installer=${sha256('fixture')}\n`)
})

test('GitHub verification failures stop the publication', async t => {
  const { run, githubMarker } = await fixture(t, 503)
  const result = run()

  assert.notEqual(result.status, 0)

  assert.match(result.stderr, /Cannot verify GitHub release state/u)

  await assert.rejects(access(githubMarker), { code: 'ENOENT' })
})

test('a failed GitHub creation can be retried', async t => {
  const { run, githubMarker } = await fixture(t, 404, { failOnce: true })

  assert.notEqual(run().status, 0)

  await assert.rejects(access(githubMarker), { code: 'ENOENT' })

  const retried = run()

  assert.equal(retried.status, 0, retried.stderr)

  await access(githubMarker)
})
