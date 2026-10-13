import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'

import { validatePluginListing } from './plugin-listing.mjs'

const listing = JSON.parse(await readFile(new URL('../../packages/plugin/listing.json', import.meta.url), 'utf8'))
const cases = JSON.parse(await readFile(new URL('../../packages/plugin/review-cases.json', import.meta.url), 'utf8'))

await test('canonical listing is complete and review cases name the public tool contract', () => {
  validatePluginListing(listing, cases)
})

for (const [name, change] of [
  ['missing privacy URL', value => {
    delete value.privacyPolicyURL
  }],
  ['insecure support URL', value => {
    value.supportURL = 'http://way.santi020k.com/support/'
  }],
  ['embedded URL credentials', value => {
    value.supportURL = 'https://user:example@way.santi020k.com/support/'
  }],
  ['asset traversal', value => {
    value.logo = './assets/../../README.md'
  }],
  ['oversized starter prompt', value => {
    value.defaultPrompt[0] = 'x'.repeat(129)
  }],
  ['duplicate starter prompt', value => {
    value.defaultPrompt[1] = value.defaultPrompt[0]
  }]
]) {
  await test(`rejects ${name}`, () => {
    const invalid = structuredClone(listing)

    change(invalid)

    assert.throws(() => validatePluginListing(invalid, cases))
  })
}

for (const [name, change] of [
  ['incomplete positive scenarios', value => {
    value.positive.pop()
  }],
  ['missing expected behavior', value => {
    delete value.positive[0].expected_behavior
  }],
  ['unknown tools', value => {
    value.positive[0]['tools_triggered'] = 'deploy_repository'
  }],
  ['private reviewer fields', value => {
    value.positive[0]['test_credentials'] = 'not-a-real-credential'
  }]
]) {
  await test(`rejects ${name}`, () => {
    const invalid = structuredClone(cases)

    change(invalid)

    assert.throws(() => validatePluginListing(listing, invalid))
  })
}
