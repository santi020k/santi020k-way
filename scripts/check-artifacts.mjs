import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { cp, mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { auditBuiltSite } from '@santi020k/site/verify'

import { readCatalog } from '../packages/way/dist/catalog.js'

const root = fileURLToPath(new URL('../', import.meta.url))
const catalog = readCatalog()
const pkg = JSON.parse(await readFile(join(root, 'packages/way/package.json'), 'utf8'))

assert.equal(catalog.version, pkg.version)

const sources = await Promise.all(
  catalog.entries.map(entry => readFile(join(root, entry.source), 'utf8'))
)

for (const [index, entry] of catalog.entries.entries()) {
  assert.equal(entry.content, sources[index], `Stale source: ${entry.id}`)

  assert.equal(entry.contentHash, createHash('sha256').update(entry.content).digest('hex'))

  assert.ok(!entry.content.includes('/Users/'), `Nonportable path: ${entry.id}`)
}

const site = join(root, 'apps/website/dist')
const siteUrl = 'https://way.santi020k.com'
const llms = await readFile(join(site, 'llms.txt'), 'utf8')
const icons = JSON.parse(await readFile(join(site, 'icons/site.webmanifest'), 'utf8')).icons

assert.ok(icons.some(icon => icon.purpose === 'maskable'))
await Promise.all(icons.map(icon => readFile(join(site, 'icons', icon.src))))

const searchIndex = JSON.parse(await readFile(join(site, 'search.json'), 'utf8'))
const sitemap = await readFile(join(site, 'sitemap.xml'), 'utf8')
const errorPage = await readFile(join(site, '404.html'), 'utf8')

const audit = await auditBuiltSite({
  distDir: site, siteUrl, requireLlmsTxt: true, requireAppleTouchIcon: true,
  requiredRoutes: [...new Set(searchIndex.map(item => item.href.split('#')[0])), '/404.html']
})

assert.deepEqual(audit.findings, [])
assert.match(errorPage, /name="robots" content="noindex\b/u)
assert.ok(!errorPage.includes('rel="canonical"'))
assert.ok(!sitemap.includes('/404/'))

const skillNames = await readdir(join(root, 'skills'))

assert.deepEqual(searchIndex.filter(item => item.meta === 'Skill').map(item => item.title).sort(), skillNames.sort())

await Promise.all(skillNames.map(async name => {
  assert.equal(searchIndex.find(item => item.title === name && item.meta === 'Skill')?.href, `/skills/${name}/`)
  assert.equal(await readFile(join(site, 'skills', `${name}.txt`), 'utf8'), await readFile(join(root, 'skills', name, 'SKILL.md'), 'utf8'))
}))

await Promise.all(searchIndex.map(async item => {
  const [route, fragment] = item.href.split('#')
  const page = await readFile(join(site, route, 'index.html'), 'utf8')

  assert.ok(page.includes(`v${pkg.version}`), `Stale site version on ${route}`)

  assert.ok(sitemap.includes(`<loc>https://way.santi020k.com${route}</loc>`), route)
  assert.ok(page.includes('name="twitter:card" content="summary_large_image"'), route)

  const schema = /<script type="application\/ld\+json">(.+?)<\/script>/su.exec(page)

  assert.ok(schema, route)
  const graph = JSON.parse(schema[1])['@graph']
  const article = /^\/(skills|standards)\/[^/]+\/$/u.test(route)
  const path = article ? `og${route.slice(0, -1)}.png` : 'og/handbook.png'
  const image = `${siteUrl}/${path}`
  const preview = await readFile(join(site, path))

  assert.ok(llms.includes(`(${siteUrl}${route})`), route)
  assert.ok(graph.length >= 3, route)
  if (article) assert.ok(graph.some(node => node['@type'] === 'TechArticle'), route)
  if (route !== '/') assert.ok(graph.some(node => node['@type'] === 'BreadcrumbList'), route)
  assert.equal(preview.toString('hex', 0, 8), '89504e470d0a1a0a', route)
  assert.equal(preview.readUInt32BE(16), 1200)
  assert.equal(preview.readUInt32BE(20), 630)

  assert.ok(page.includes(`property="og:image" content="${image}"`), `Missing Open Graph preview on ${route}`)
  assert.ok(page.includes(`name="twitter:image" content="${image}"`), `Missing X preview on ${route}`)

  if (fragment) assert.ok(page.includes(`id="${fragment}"`), `Missing search target: ${item.href}`)
}))

const readJson = async path => JSON.parse(await readFile(path, 'utf8'))

const checkSkillReferences = async (plugin, skill) => {
  const content = await readFile(join(plugin, 'skills', skill, 'SKILL.md'), 'utf8')
  const references = [...content.matchAll(/\]\((references\/[^)]+)\)/gu)].map(match => match[1])

  const referenceContents = await Promise.all(
    references.map(reference => readFile(join(plugin, 'skills', skill, reference), 'utf8'))
  )

  for (const referenceContent of referenceContents) assert.ok(referenceContent)
}

const checkHost = async (sandbox, host) => {
  const marketplaceDirectory = join(sandbox, host)
  const plugin = join(sandbox, host, 'santi020k-way')

  await cp(join(root, 'packages/plugin/dist', host), marketplaceDirectory, { recursive: true })

  const marketplace = await readJson(join(marketplaceDirectory, host === 'claude' ? '.claude-plugin/marketplace.json' : '.agents/plugins/marketplace.json'))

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

  const [manifest, hostManifest] = await Promise.all([
    readJson(join(plugin, 'plugin.json')),
    readJson(join(plugin, `.${host}-plugin/plugin.json`))
  ])

  assert.equal(manifest.version, pkg.version)

  assert.equal(manifest.name, 'santi020k-way')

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

  const [pluginSkills, sourceSkills] = await Promise.all([
    readdir(join(plugin, 'skills')),
    readdir(join(root, 'skills'))
  ])

  await Promise.all(pluginSkills.map(skill => checkSkillReferences(plugin, skill)))

  assert.deepEqual([...pluginSkills].sort(), [...sourceSkills].sort())

  const script = 'skills/merge-into-release/scripts/git-task.mjs'

  const [pluginScript, sourceScript] = await Promise.all([
    readFile(join(plugin, script), 'utf8'),
    readFile(join(root, script), 'utf8')
  ])

  assert.equal(pluginScript, sourceScript)
}

const sandbox = await mkdtemp(join(tmpdir(), 'way-artifacts-'))

try {
  // Settle every host before cleanup so no copy is still writing into the sandbox.
  const results = await Promise.allSettled(['codex', 'claude'].map(host => checkHost(sandbox, host)))
  const failure = results.find(result => result.status === 'rejected')

  if (failure) throw failure.reason

  const packageFiles = await Promise.all(
    ['README.md', 'LICENSE'].map(path => readFile(join(root, 'packages/way', path), 'utf8'))
  )

  for (const packageFile of packageFiles) assert.ok(packageFile)

  console.log('Catalog provenance and portable skills passed.')
} finally {
  await rm(sandbox, { recursive: true, force: true })
}
