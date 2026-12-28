import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { test } from 'node:test'

import { publishInstaller } from './npm-release.mjs'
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
