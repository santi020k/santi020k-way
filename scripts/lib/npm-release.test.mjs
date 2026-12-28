import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { test } from 'node:test'

import { installerArchive, npmPublishArgs, publishInstaller, recovery, verifyNpmRecovery } from './npm-release.mjs'
import { sha256 } from './release-assets.mjs'

const bytes = Buffer.from('installer')
const integrity = `sha512-${createHash('sha512').update(bytes).digest('base64')}`
const version = '0.3.0'
const metadata = (digest, latest = version) => Response.json({
  name: '@santi020k/way',
  versions: { [latest]: { dist: { integrity: digest } } },
  'dist-tags': { latest }
})

const options = {
  version, bytes, checksum: sha256(bytes),
  wait: () => {},
  publish: () => assert.fail('Publication must be skipped.')
}

test('publish once and verify after registry propagation', async () => {
  let publishes = 0
  const responses = [404, 404, 200]

  await publishInstaller({
    ...options,
    request: () => responses.shift() === 404 ? new Response(null, { status: 404 }) : metadata(integrity),
    publish: () => {
      publishes += 1
    }
  })

  assert.equal(publishes, 1)
  assert.equal(responses.length, 0)
})

test('retries accept only identical registry bytes', async () => {
  await publishInstaller({ ...options, request: () => metadata(integrity) })
  await assert.rejects(publishInstaller({ ...options, request: () => metadata('different') }), /differ/u)
})

test('fail closed for changed releases, newer versions and registry errors', async () => {
  await assert.rejects(publishInstaller({ ...options, checksum: '', request: () => assert.fail() }), /checksum/u)
  await assert.rejects(publishInstaller({ ...options, request: () => metadata(integrity, '0.10.0') }), /backwards/u)
  await assert.rejects(publishInstaller({ ...options, request: () => new Response(null, { status: 503 }) }), /503/u)
})

test('the initial prerelease can be followed by the stable version', async () => {
  let published = false

  await publishInstaller({
    ...options,
    request: () => metadata(integrity, published ? version : '0.3.0-rc.0'),
    publish: () => {
      published = true
    }
  })
  assert.ok(published)
})

test('npm publishes an explicit local archive with provenance', () => {
  const archive = installerArchive(version)

  assert.equal(archive, './dist/santi020k-way-0.3.0.tgz')
  assert.deepEqual(npmPublishArgs(archive), [
    'publish', archive, '--access', 'public', '--provenance', '--ignore-scripts',
    '--registry=https://registry.npmjs.org'
  ])
})

const publishedTags = (overrides = {}) => {
  const calls = []
  const answers = {
    'ls-remote refs/tags/v0.3.0': `${recovery.commit}\trefs/tags/v0.3.0`,
    'ls-remote refs/tags/marketplace-v0.3.0': `4a9b8a76f36490972dadebad911772f1a45796fd\trefs/tags/marketplace-v0.3.0`,
    'merge-base': '',
    ...overrides
  }

  const git = args => {
    calls.push(args)

    const key = args[0] === 'ls-remote' ? `ls-remote ${args[3]}` : args[0]
    const answer = answers[key]

    if (answer instanceof Error) throw answer

    return answer
  }

  return { git, calls }
}

test('npm recovery returns the pinned installer for the published 0.3.0 tags only', () => {
  const { git, calls } = publishedTags()

  assert.equal(recovery.installer, '755c0a9b027428f949a70a0f1c92a46ba2441754a29a95b67e8e3635c09038fe')
  assert.equal(recovery.commit, 'a8185f49cf56a3e9d944af71f921e23ed625bad3')
  assert.equal(verifyNpmRecovery({ version, checksum: '', git }), recovery.installer)
  assert.ok(calls.every(([command]) => ['ls-remote', 'merge-base'].includes(command)),
    'recovery must not create or move tags')

  const annotated = publishedTags({
    'ls-remote refs/tags/v0.3.0': `0123456789abcdef0123456789abcdef01234567\trefs/tags/v0.3.0\n${recovery.commit}\trefs/tags/v0.3.0^{}`
  })

  assert.equal(verifyNpmRecovery({ version, git: annotated.git }), recovery.installer)
})

const check = (overrides, input = {}) => () =>
  verifyNpmRecovery({ version, checksum: '', git: publishedTags(overrides).git, ...input })

test('npm recovery fails closed outside the verified 0.3.0 release', () => {
  assert.throws(check({}, { version: '0.3.1' }), /only authorized/u)
  assert.throws(check({}, { checksum: 'other' }), /newly published/u)
  assert.throws(check({ 'ls-remote refs/tags/v0.3.0': '' }), /not published at/u)
  assert.throws(check({ 'ls-remote refs/tags/v0.3.0': `other\trefs/tags/v0.3.0` }), /not published at/u)
  assert.throws(check({ 'merge-base': new Error('exit 1') }), /not part of this main/u)
  assert.throws(check({ 'ls-remote refs/tags/marketplace-v0.3.0': '' }), /marketplace-v0\.3\.0 is not published/u)
  assert.throws(check({ 'ls-remote refs/tags/marketplace-v0.3.0': 'other' }), /verified commit/u)
})

test('recovery checksum still rejects different installer bytes', async () => {
  await assert.rejects(publishInstaller({ ...options, checksum: recovery.installer, request: () => assert.fail() }), /checksum/u)
})

test('published bytes must match even after a successful write', async () => {
  let published = false

  await assert.rejects(publishInstaller({
    ...options,
    request: () => published ? metadata('wrong') : new Response(null, { status: 404 }),
    publish: () => {
      published = true
    }
  }), /differ/u)
})
