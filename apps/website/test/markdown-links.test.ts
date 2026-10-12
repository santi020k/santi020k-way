import assert from 'node:assert/strict'
import { test } from 'node:test'

import { createMarkdownProcessor } from '@astrojs/markdown-remark'

import { localTemplateLinks } from '../src/lib/markdown-links.ts'

const render = async (content: string, source = 'standards/way-of-working.md'): Promise<string> => {
  const processor = await createMarkdownProcessor({
    remarkPlugins: [[localTemplateLinks, { source }]]
  })

  return (await processor.render(content)).code
}

await test('catalog links preserve section fragments and query parameters', async () => {
  const html = await render('[Quality](../docs/quality-standard.md?view=compact#validation)')

  assert.match(html, /href="\/standards\/quality\/\?view=compact#validation"/u)
})

await test('reference links use the same catalog and download routes as inline links', async () => {
  const html = await render('[Quality][guide]\n\n[guide]: ../docs/quality-standard.md#validation\n\n[Template][template]\n\n[template]: ../templates/README-library.md')

  assert.match(html, /href="\/standards\/quality\/#validation"/u)

  assert.match(html, /href="\/downloads\/README-library.md"/u)
})

await test('template downloads resolve relative to the owning source directory', async () => {
  const html = await render('[Template](../../templates/README-library.md?raw=1#usage)', 'standards/decisions/example.md')

  assert.match(html, /href="\/downloads\/README-library.md\?raw=1#usage"/u)
})

await test('ordinary catalog links still resolve from the owning document', async () => {
  const html = await render('[Quality](../docs/quality-standard.md)\n\n[Template](../templates/README-library.md)')

  assert.match(html, /href="\/standards\/quality\/"/u)

  assert.match(html, /href="\/downloads\/README-library.md"/u)
})

await test('external URLs, page anchors, site routes and code examples stay intact', async () => {
  const html = await render('[External](https://example.com/quality.md#test)\n\n[Network](//example.com/guide)\n\n[Section](#section)\n\n[Site](/start/)\n\n```md\n[Quality](../docs/quality-standard.md)\n```')

  for (const href of ['https://example.com/quality.md#test', '//example.com/guide', '#section', '/start/'])
    assert.ok(html.includes(`href="${href}"`), href)

  assert.ok(html.includes('../docs/quality-standard.md'))
})
