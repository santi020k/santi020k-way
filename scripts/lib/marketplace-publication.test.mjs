import assert from 'node:assert/strict'
import { test } from 'node:test'

import { publishMarketplace } from './marketplace-publication.mjs'

const source = 'a'.repeat(40)
const previous = 'b'.repeat(40)
const next = 'c'.repeat(40)
const tree = 'd'.repeat(40)
const files = [['README.md', 'Catalog plugin']]

const fixture = metadata => {
  const calls = []

  const request = async (method, path, body) => {
    calls.push({ method, path, body })

    if (method === 'GET' && path.startsWith('git/ref/')) return metadata ? { object: { sha: previous } } : undefined

    if (method === 'GET' && path.startsWith('git/commits/')) return { tree: { sha: tree } }

    if (method === 'GET') return { encoding: 'base64', content: Buffer.from(JSON.stringify(metadata)).toString('base64') }

    if (path === 'git/trees') return { sha: tree }

    if (path === 'git/commits') return { sha: next }

    return {}
  }

  return { calls, request }
}

await test('first marketplace publication creates a generated branch with no unrelated files', async () => {
  const { request, calls } = fixture()

  assert.deepEqual(await publishMarketplace({ request, files, version: '1.0.0', commit: source }), { status: 'published', commit: next })

  const createdTree = calls.find(call => call.path === 'git/trees').body

  assert.deepEqual(createdTree.tree.map(entry => entry.path), ['README.md', 'version.json'])

  assert.equal(createdTree.base_tree, undefined)

  assert.deepEqual(calls.at(-1).body, { ref: 'refs/heads/plugin-marketplace', sha: next })
})

await test('newer version advances the owned branch without force and preserves history', async () => {
  const { request, calls } = fixture({ generatedBy: 'way-release', version: '0.2.0', sourceCommit: previous })

  await publishMarketplace({ request, files, version: '1.0.0', commit: source })

  assert.deepEqual(calls.find(call => call.path === 'git/commits').body.parents, [previous])

  assert.equal(calls.at(-1).method, 'PATCH')

  assert.deepEqual(calls.at(-1).body, { sha: next, force: false })
})

await test('retry of the same source is idempotent', async () => {
  const { request, calls } = fixture({ generatedBy: 'way-release', version: '1.0.0', sourceCommit: source })

  assert.deepEqual(await publishMarketplace({ request, files, version: '1.0.0', commit: source }), { status: 'unchanged', commit: previous })

  assert.ok(calls.every(call => call.method === 'GET' || call.path === 'git/trees'))

  assert.ok(calls.some(call => call.path === `git/commits/${previous}`))
})

await test('retry rejects changed plugin payload even when ownership metadata is intact', async () => {
  const { request, calls } = fixture({ generatedBy: 'way-release', version: '1.0.0', sourceCommit: source })

  const changed = (method, path, body) => path.startsWith('git/commits/') ?
    Promise.resolve({ tree: { sha: 'e'.repeat(40) } }) :
    request(method, path, body)

  await assert.rejects(publishMarketplace({ request: changed, files, version: '1.0.0', commit: source }), /payload differs/u)

  assert.ok(calls.every(call => call.method === 'GET' || call.path === 'git/trees'))
})

for (const [name, metadata] of [
  ['unowned branch', { generatedBy: 'human', version: '0.2.0', sourceCommit: previous }],
  ['newer release', { generatedBy: 'way-release', version: '2.0.0', sourceCommit: previous }],
  ['same version with different source', { generatedBy: 'way-release', version: '1.0.0', sourceCommit: previous }]
]) {
  await test(`rejects ${name} before writes`, async () => {
    const { request, calls } = fixture(metadata)

    await assert.rejects(publishMarketplace({ request, files, version: '1.0.0', commit: source }))

    assert.ok(calls.every(call => call.method === 'GET'))
  })
}

await test('racing branch updates fail without retrying a force update', async () => {
  const { request, calls } = fixture({ generatedBy: 'way-release', version: '0.2.0', sourceCommit: previous })

  const racing = async (method, path, body) => {
    const result = await request(method, path, body)

    if (method === 'PATCH') throw new Error('HTTP 422 concurrent update')

    return result
  }

  await assert.rejects(publishMarketplace({ request: racing, files, version: '1.0.0', commit: source }), /concurrent update/u)

  assert.equal(calls.filter(call => call.method === 'PATCH').length, 1)

  assert.equal(calls.at(-1).body.force, false)
})
