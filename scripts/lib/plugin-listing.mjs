import assert from 'node:assert/strict'

const requiredText = (value, name, maximum) => {
  assert.equal(typeof value, 'string', `${name} must be text.`)

  assert.ok(value.trim().length > 0 && value.length <= maximum, `${name} has an invalid length.`)
}

export const validatePluginListing = (listing, cases) => {
  for (const key of ['displayName', 'shortDescription']) requiredText(listing[key], key, 30)

  for (const key of ['longDescription', 'developerName', 'category']) requiredText(listing[key], key, 4000)

  for (const key of ['websiteURL', 'supportURL', 'privacyPolicyURL', 'termsOfServiceURL']) {
    requiredText(listing[key], key, 1024)

    const url = new URL(listing[key])

    assert.ok(url.protocol === 'https:' && !url.username && !url.password && !url.hash, `${key} must be a public HTTPS URL without credentials or fragments.`)
  }

  for (const key of ['composerIcon', 'logo'])
    assert.match(listing[key], /^\.\/assets\/[a-z0-9-]+\.svg$/u, `${key} must reference a bundled SVG in assets.`)

  assert.ok(Array.isArray(listing.capabilities) && listing.capabilities.length > 0, 'Capabilities are required.')

  listing.capabilities.forEach(value => requiredText(value, 'capability', 128))

  assert.ok(Array.isArray(listing.defaultPrompt) && listing.defaultPrompt.length > 0 && listing.defaultPrompt.length <= 3, 'Use one to three starter prompts.')

  listing.defaultPrompt.forEach(value => requiredText(value, 'defaultPrompt', 128))

  assert.equal(new Set(listing.defaultPrompt).size, listing.defaultPrompt.length, 'Starter prompts must be unique.')

  assert.equal(cases.positive?.length, 5, 'MCP review requires five positive cases.')

  assert.equal(cases.negative?.length, 3, 'MCP review requires three negative cases.')

  for (const item of [...cases.positive, ...cases.negative]) {
    for (const key of ['description', 'prompt', 'expected_behavior']) requiredText(item[key], key, 4000)

    // Credentials and private reviewer instructions belong in the host portal only.
    assert.ok(Object.keys(item).every(key => ['description', 'prompt', 'tools_triggered', 'expected_behavior'].includes(key)), 'Unsupported review case field.')
  }

  for (const item of cases.positive) {
    requiredText(item.tools_triggered, 'tools_triggered', 256)

    assert.ok(item.tools_triggered.split(',').every(name => ['catalog_info', 'search_standards', 'get_standard'].includes(name.trim())), 'Review cases must name existing catalog tools.')
  }
}
