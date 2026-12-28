import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { test } from 'node:test'

const plugin = new URL('../../packages/codex-directory/', import.meta.url)
const json = file => JSON.parse(readFileSync(new URL(file, plugin), 'utf8'))

test('the Codex directory package declares one public server and complete review materials', () => {
  const manifest = json('.codex-plugin/plugin.json')
  const { review } = manifest.extensions['com.openai']

  assert.deepEqual(json(manifest.mcpServers), {
    mcpServers: {
      way: { url: 'https://way.santi020k.com/mcp', extensions: { 'com.openai': { auth: { type: 'none' } } } }
    }
  })
  assert.equal(manifest.version, json('../mcp/package.json').version)
  assert.ok(manifest.interface.shortDescription.length <= 30,
    'The directory portal limits interface.shortDescription to 30 characters')
  assert.equal(review.test_cases.positive.length, 5)
  assert.equal(review.test_cases.negative.length, 3)
  assert.deepEqual([...new Set(review.test_cases.positive.map(item => item.tools_triggered))].sort(),
    ['read_standard', 'repository_guidance', 'search_standards'])

  for (const path of [manifest.interface.logo, manifest.interface.composerIcon, './skills/way-guidance/SKILL.md'])
    assert.ok(existsSync(new URL(path, plugin)))

  for (const url of [review.demo_recording_url, manifest.interface.privacyPolicyURL, manifest.interface.termsOfServiceURL]) {
    const resource = new URL(url)

    assert.equal(resource.origin, 'https://way.santi020k.com')
    assert.ok(existsSync(new URL(`../../apps/website/public${resource.pathname}`, plugin)))
  }
})
