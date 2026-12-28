import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'

import { buildWebsiteSources } from './website-sources.mjs'

test('website regeneration removes retired sources and templates while preserving static assets', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'way-website-sources-'))

  t.after(() => rm(directory, { recursive: true, force: true }))

  const root = pathToFileURL(`${directory}/`)
  const templates = new URL('templates/', root)
  const publicRoot = new URL('apps/website/public/', root)

  await mkdir(templates, { recursive: true })

  await mkdir(publicRoot, { recursive: true })

  await writeFile(new URL('favicon.svg', publicRoot), 'static asset')

  await writeFile(new URL('old.md', templates), 'old template')

  await buildWebsiteSources(root, [{ id: 'retired', content: 'old guidance' }])

  await rm(new URL('old.md', templates))

  await writeFile(new URL('current.md', templates), 'current template')

  const regenerateAndVerify = async () => {
    await buildWebsiteSources(root, [{ id: 'current', content: 'current guidance' }])

    const [sources, downloads, source, download, asset] = await Promise.all([
      readdir(new URL('sources/', publicRoot)),
      readdir(new URL('downloads/', publicRoot)),
      readFile(new URL('sources/current.md', publicRoot), 'utf8'),
      readFile(new URL('downloads/current.md', publicRoot), 'utf8'),
      readFile(new URL('favicon.svg', publicRoot), 'utf8')
    ])

    assert.deepEqual(sources, ['current.md'])

    assert.deepEqual(downloads, ['current.md'])

    assert.equal(source, 'current guidance')

    assert.equal(download, 'current template')

    assert.equal(asset, 'static asset')
  }

  // Regenerating twice must produce the same result.
  await regenerateAndVerify()

  await regenerateAndVerify()
})
