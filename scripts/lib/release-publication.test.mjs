import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { releaseArchives } from './release-files.mjs'
import { createSubmissionArchive } from './submission-archives.mjs'

const publisher = fileURLToPath(new URL('../publish-release.mjs', import.meta.url))
const commit = 'a'.repeat(40)

const fixture = async (
  t, releaseStatus, registryStatus = 404, failedCommand,
  publishedState = { status: 200, incomplete: false }
) => {
  const root = await mkdtemp(join(tmpdir(), 'way-publication-'))

  t.after(() => rm(root, { recursive: true, force: true }))

  const bin = join(root, 'bin')
  const npmMarker = join(root, 'npm-published')
  const githubMarker = join(root, 'github-published')
  const preload = join(root, 'fetch.mjs')
  const attempt = join(root, 'failed-attempt')

  await mkdir(bin)

  await mkdir(join(root, 'packages/way'), { recursive: true })

  await writeFile(join(root, 'packages/way/package.json'), JSON.stringify({ version: '0.1.0' }))

  const output = join(root, 'dist')
  const names = releaseArchives('0.1.0').map(archive => archive.name)
  const sums = []
  const assets = []

  await mkdir(output)

  await writeFile(join(root, 'source.txt'), 'checked release source')

  const plugin = join(root, 'santi020k-way')

  await mkdir(plugin)

  await writeFile(join(plugin, 'plugin.json'), '{"name":"santi020k-way","version":"0.1.0"}')

  for (const name of names) {
    const path = join(output, name)

    if (name.endsWith('.zip')) await writeFile(path, await createSubmissionArchive(plugin))
    else execFileSync('tar', ['-czf', path, '-C', root, 'source.txt'])

    const content = await readFile(path)

    sums.push(`${createHash('sha256').update(content).digest('hex')}  ${name}`)

    assets.push({ name, id: assets.length + 1, size: content.length })
  }

  const checksums = `${sums.join('\n')}\n`

  await writeFile(join(output, 'SHA256SUMS'), checksums)

  assets.push({ name: 'SHA256SUMS', id: assets.length + 1, size: Buffer.byteLength(checksums) })

  const remote = join(root, 'remote')

  await mkdir(remote)

  for (const asset of assets) await writeFile(join(remote, asset.name), await readFile(join(output, asset.name)))

  if (publishedState.corruption === 'size') assets[0].size++

  if (publishedState.corruption === 'checksum') {
    const content = await readFile(join(remote, names[0]))

    content[20] ^= 1

    await writeFile(join(remote, names[0]), content)
  }

  if (publishedState.corruption === 'payload' || publishedState.corruption === 'zip-payload') {
    const index = publishedState.corruption === 'zip-payload' ? names.findIndex(name => name.endsWith('.zip')) : 0
    const name = names[index]

    if (name.endsWith('.zip')) {
      await writeFile(join(plugin, 'plugin.json'), '{"name":"wrong-source"}')

      await writeFile(join(remote, name), await createSubmissionArchive(plugin))
    } else {
      await writeFile(join(root, 'source.txt'), 'different release source')

      execFileSync('tar', ['-czf', join(remote, name), '-C', root, 'source.txt'])
    }

    const content = await readFile(join(remote, name))

    assets[index].size = content.length

    sums[index] = `${createHash('sha256').update(content).digest('hex')}  ${name}`

    await writeFile(join(remote, 'SHA256SUMS'), `${sums.join('\n')}\n`)
  }

  const fake = async (name, content) => writeFile(
    join(bin, name), `#!${process.execPath}\n${content}\n`, { mode: 0o755 }
  )

  await fake('git', `console.log(process.argv[2] === 'ls-remote' ? '${commit}\\trefs/tags/v0.1.0' : '${commit}')`)

  const failOnce = command => failedCommand === command ?
    `
if (!existsSync(${JSON.stringify(attempt)})) {
  writeFileSync(${JSON.stringify(attempt)}, 'attempted');
  process.exit(1);
}
` :
    ''

  await fake('npm', `
import { appendFileSync, existsSync, writeFileSync } from 'node:fs';
${failOnce('npm')}
appendFileSync(${JSON.stringify(npmMarker)}, 'published\\n');
`)

  await fake('gh', `
import { existsSync, writeFileSync } from 'node:fs';
${failOnce('gh')}
writeFileSync(${JSON.stringify(githubMarker)}, 'published');
`)

  await writeFile(preload, `
import { existsSync, readFileSync } from 'node:fs';
const assets = ${JSON.stringify(assets)};
globalThis.fetch = async input => {
  const url = String(input);
  if (url.startsWith('https://api.github.com/repos/test/way/releases/tags/'))
    return existsSync(${JSON.stringify(githubMarker)})
      ? Response.json({ assets: ${publishedState.incomplete ? '[]' : 'assets'}.filter(asset => !${JSON.stringify(publishedState.missingZips ?? [])}.includes(asset.name)) }, { status: ${publishedState.status} })
      : Response.json({ assets: [] }, { status: ${releaseStatus} });
  if (url.startsWith('https://api.github.com/repos/test/way/releases/assets/')) {
    const asset = assets.find(item => url.endsWith('/' + item.id));
    if (!asset) throw new Error('Unexpected asset request');
    return new Response(readFileSync(${JSON.stringify(remote)} + '/' + asset.name));
  }
  if (url.startsWith('https://registry.npmjs.org/'))
    return existsSync(${JSON.stringify(npmMarker)})
      ? Response.json({ gitHead: '${commit}' })
      : Response.json({}, { status: ${registryStatus} });
  throw new Error('Unexpected network request: ' + url);
};
`)

  const run = () => spawnSync(process.execPath, ['--import', preload, publisher], {
    cwd: root,
    env: {
      ...process.env,
      PATH: [bin, process.env.PATH].filter(Boolean).join(delimiter),
      GITHUB_ACTIONS: 'true',
      GITHUB_REF: 'refs/heads/main',
      GITHUB_SHA: commit,
      GITHUB_REPOSITORY: 'test/way',
      GH_TOKEN: 'test-token',
      WAY_PUBLISH_NPM: 'true'
    },
    encoding: 'utf8'
  })

  return { run, npmMarker, githubMarker }
}

test('an incomplete existing GitHub release blocks npm publication', async t => {
  const { run, npmMarker, githubMarker } = await fixture(t, 200)
  const result = run()

  assert.notEqual(result.status, 0)

  assert.match(result.stderr, /Existing release is incomplete/u)

  await assert.rejects(access(npmMarker), { code: 'ENOENT' })

  await assert.rejects(access(githubMarker), { code: 'ENOENT' })
})

test('a verified absent release publishes npm and GitHub from the checked commit', async t => {
  const { run, npmMarker, githubMarker } = await fixture(t, 404)
  const result = run()

  assert.equal(result.status, 0, result.stderr)

  await access(npmMarker)

  await access(githubMarker)

  assert.match(result.stdout, /Verified immutable release/u)
})

test('registry verification failures block GitHub publication', async t => {
  const { run, npmMarker, githubMarker } = await fixture(t, 404, 503)
  const result = run()

  assert.notEqual(result.status, 0)

  assert.match(result.stderr, /Cannot verify npm release state/u)

  await assert.rejects(access(npmMarker), { code: 'ENOENT' })

  await assert.rejects(access(githubMarker), { code: 'ENOENT' })
})

test('GitHub verification failures block npm publication', async t => {
  const { run, npmMarker, githubMarker } = await fixture(t, 503)
  const result = run()

  assert.notEqual(result.status, 0)

  assert.match(result.stderr, /Cannot verify GitHub release state/u)

  await assert.rejects(access(npmMarker), { code: 'ENOENT' })

  await assert.rejects(access(githubMarker), { code: 'ENOENT' })
})

test('an existing npm version without matching provenance blocks GitHub publication', async t => {
  const { run, npmMarker, githubMarker } = await fixture(t, 404, 200)
  const result = run()

  assert.notEqual(result.status, 0)

  assert.match(result.stderr, /different or missing source provenance/u)

  await assert.rejects(access(npmMarker), { code: 'ENOENT' })

  await assert.rejects(access(githubMarker), { code: 'ENOENT' })
})

test('a failed GitHub creation can be retried without republishing the existing npm version', async t => {
  const { run, npmMarker, githubMarker } = await fixture(t, 404, 404, 'gh')
  const failed = run()

  assert.notEqual(failed.status, 0)

  assert.equal(await readFile(npmMarker, 'utf8'), 'published\n')

  await assert.rejects(access(githubMarker), { code: 'ENOENT' })

  const retried = run()

  assert.equal(retried.status, 0, retried.stderr)

  assert.match(retried.stdout, /Matching npm version already exists/u)

  assert.equal(await readFile(npmMarker, 'utf8'), 'published\n')

  await access(githubMarker)
})

test('a failed npm command blocks GitHub creation and a retry completes publication', async t => {
  const { run, npmMarker, githubMarker } = await fixture(t, 404, 404, 'npm')
  const failed = run()

  assert.notEqual(failed.status, 0)

  await assert.rejects(access(npmMarker), { code: 'ENOENT' })

  await assert.rejects(access(githubMarker), { code: 'ENOENT' })

  const retried = run()

  assert.equal(retried.status, 0, retried.stderr)

  assert.equal(await readFile(npmMarker, 'utf8'), 'published\n')

  await access(githubMarker)
})

for (const [status, diagnostic] of [
  [200, /Published release is incomplete/u],
  [503, /Cannot verify GitHub release state/u]
]) {
  test(`first publication verifies uploaded assets before reporting success (HTTP ${status})`, async t => {
    const { run, githubMarker } = await fixture(t, 404, 404, undefined, { status, incomplete: true })
    const result = run()

    await access(githubMarker)

    assert.notEqual(result.status, 0)

    assert.match(result.stderr, diagnostic)

    assert.doesNotMatch(result.stdout, /Verified immutable release/u)
  })
}

for (const [corruption, diagnostic] of [
  ['size', /Remote release asset size mismatch/u],
  ['checksum', /Remote release checksum mismatch/u],
  ['payload', /Remote release payload differs from the checked revision/u],
  ['zip-payload', /Remote release payload differs from the checked revision/u]
]) {
  test(`first publication rejects a remote ${corruption} mismatch`, async t => {
    const { run, githubMarker } = await fixture(t, 404, 404, undefined, { status: 200, corruption })
    const result = run()

    await access(githubMarker)

    assert.notEqual(result.status, 0)

    assert.match(result.stderr, diagnostic)

    assert.doesNotMatch(result.stdout, /Verified immutable release/u)
  })
}

for (const hosts of [['codex'], ['claude'], ['codex', 'claude']]) {
  test(`publication rejects missing ${hosts.join(' and ')} submission ZIPs`, async t => {
    const missingZips = hosts.map(host => `santi020k-way-${host}-remote-0.1.0.zip`)
    const { run } = await fixture(t, 404, 404, undefined, { status: 200, missingZips })
    const result = run()

    assert.notEqual(result.status, 0)

    assert.match(result.stderr, /Published release is incomplete/u)

    assert.doesNotMatch(result.stdout, /Verified immutable release/u)
  })
}
