import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { cp, mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { readCatalog } from '../packages/way/dist/catalog.js'

const root = fileURLToPath(new URL('../', import.meta.url))
const catalog = readCatalog()
const pkg = JSON.parse(await readFile(join(root, 'packages/way/package.json'), 'utf8'))

assert.equal(catalog.version, pkg.version)

for (const entry of catalog.entries) {
  assert.equal(entry.content, await readFile(join(root, entry.source), 'utf8'), `Stale source: ${entry.id}`)

  assert.equal(entry.contentHash, createHash('sha256').update(entry.content).digest('hex'))

  assert.ok(!entry.content.includes('/Users/'), `Nonportable path: ${entry.id}`)
}

const site = join(root, 'apps/website/dist')
const index = JSON.parse(await readFile(join(site, 'search.json'), 'utf8'))
const skillNames = await readdir(join(root, 'skills'))

assert.deepEqual(index.filter(item => item.meta === 'Skill').map(item => item.title).sort(), skillNames.sort())

for (const name of skillNames)
  assert.equal(await readFile(join(site, 'skills', `${name}.txt`), 'utf8'), await readFile(join(root, 'skills', name, 'SKILL.md'), 'utf8'))

for (const item of index) {
  const [route, fragment] = item.href.split('#')
  const page = await readFile(join(site, route, 'index.html'), 'utf8')

  assert.ok(page.includes(`v${pkg.version}`), `Stale site version on ${route}`)

  if (fragment) assert.ok(page.includes(`id="${fragment}"`), `Missing search target: ${item.href}`)
}

const sandbox = await mkdtemp(join(tmpdir(), 'way-artifacts-'))

try {
  for (const host of ['codex', 'claude']) {
    const marketplaceDirectory = join(sandbox, host)
    const plugin = join(sandbox, host, 'santi020k-way')

    await cp(join(root, 'packages/plugin/dist', host), marketplaceDirectory, { recursive: true })

    const marketplace = JSON.parse(await readFile(join(marketplaceDirectory, host === 'claude' ? '.claude-plugin/marketplace.json' : '.agents/plugins/marketplace.json'), 'utf8'))

    assert.equal(marketplace.name, 'santi020k-way')

    assert.equal(marketplace.plugins.length, 1)

    const listing = marketplace.plugins[0]

    assert.equal(listing.name, 'santi020k-way')

    if (host === 'claude') {
      assert.deepEqual(marketplace.owner, pkg.author)

      assert.equal(marketplace.metadata.description, pkg.description)

      assert.equal(listing.source, './santi020k-way')

      assert.equal(listing.description, pkg.description)
    } else {
      assert.equal(marketplace.interface.displayName, 'The santi020k Way')

      assert.deepEqual(listing.source, { source: 'local', path: './santi020k-way' })

      assert.deepEqual(listing.policy, { installation: 'AVAILABLE', authentication: 'ON_INSTALL' })
    }

    const manifest = JSON.parse(await readFile(join(plugin, 'plugin.json'), 'utf8'))

    assert.equal(manifest.version, pkg.version)

    assert.equal(manifest.name, 'santi020k-way')

    const hostManifest = JSON.parse(await readFile(join(plugin, `.${host}-plugin/plugin.json`), 'utf8'))

    assert.equal(hostManifest.skills, './skills/')

    if (host === 'codex') {
      for (const field of ['displayName', 'shortDescription', 'longDescription', 'developerName', 'category']) {
        assert.equal(typeof hostManifest.interface?.[field], 'string', `Missing Codex interface.${field}`)

        assert.ok(hostManifest.interface[field].trim().length > 0)
      }

      assert.ok(hostManifest.interface.displayName.length <= 30)

      assert.ok(hostManifest.interface.shortDescription.length <= 30)

      assert.ok(Array.isArray(hostManifest.interface.defaultPrompt) && hostManifest.interface.defaultPrompt.length > 0)

      assert.ok(hostManifest.interface.defaultPrompt.every(prompt => typeof prompt === 'string' && prompt.trim().length > 0))

      assert.ok(Array.isArray(hostManifest.interface.capabilities) && hostManifest.interface.capabilities.length > 0)
    }

    for (const skill of await readdir(join(plugin, 'skills'))) {
      const content = await readFile(join(plugin, 'skills', skill, 'SKILL.md'), 'utf8')

      for (const match of content.matchAll(/\]\((references\/[^)]+)\)/gu)) {
        assert.ok(await readFile(join(plugin, 'skills', skill, match[1]), 'utf8'))
      }
    }

    assert.deepEqual((await readdir(join(plugin, 'skills'))).sort(), (await readdir(join(root, 'skills'))).sort())

    const script = 'skills/merge-into-release/scripts/git-task.mjs'

    assert.equal(await readFile(join(plugin, script), 'utf8'), await readFile(join(root, script), 'utf8'))
  }

  for (const path of ['README.md', 'LICENSE']) assert.ok(await readFile(join(root, 'packages/way', path), 'utf8'))

  console.log('Catalog provenance and portable skills passed.')
} finally {
  await rm(sandbox, { recursive: true, force: true })
}
