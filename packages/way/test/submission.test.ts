import assert from 'node:assert/strict'
import { test } from 'node:test'

import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'

import { readCatalog } from '../dist/catalog.js'
import { handleMcpRequest } from '../dist/http.js'

const textContent = (result: Awaited<ReturnType<Client['callTool']>>): string => {
  const block = result.content.find(item => item.type === 'text')

  assert.ok(block?.type === 'text')

  return block.text
}

await test('submission scenarios expose public provenance, useful guidance, and safe empty results', async () => {
  const client = new Client({ name: 'way-submission-test', version: '1.0.0' })

  const transport = new StreamableHTTPClientTransport(new URL('https://way.santi020k.com/mcp'), {
    fetch: (url, init) => {
      const request = new Request(url, init)

      request.headers.set('Host', new URL(request.url).host)

      return handleMcpRequest(request)
    }
  })

  try {
    await client.connect(transport)

    const catalog = readCatalog()
    const info = await client.callTool({ name: 'catalog_info', arguments: {} })

    assert.ok(textContent(info).includes(catalog.hash))

    for (const id of ['design', 'release']) {
      const matches = await client.callTool({ name: 'search_standards', arguments: { query: id } })

      assert.ok(textContent(matches).includes(`"id":"${id}"`))
    }

    for (const id of ['design', 'release', 'agent-configuration']) {
      const result = await client.callTool({ name: 'get_standard', arguments: { id } })
      const entry = catalog.entries.find(item => item.id === id)

      assert.ok(entry)

      assert.deepEqual(JSON.parse(textContent(result)), entry)
    }

    const empty = await client.callTool({ name: 'search_standards', arguments: { query: 'way-review-no-match-7b6f92' } })

    assert.deepEqual(JSON.parse(textContent(empty)), [])

    const unknown = await client.callTool({ name: 'get_standard', arguments: { id: '../../etc/passwd' } })

    assert.equal(unknown.isError, true)

    assert.equal(textContent(unknown), 'Unknown standard. Search the catalog for a valid ID.')

    const tools = await client.listTools()

    assert.deepEqual(tools.tools.map(tool => tool.name).sort(), ['catalog_info', 'get_standard', 'search_standards'])

    assert.ok(tools.tools.every(tool => tool.annotations?.readOnlyHint && !tool.annotations.destructiveHint))
  } finally {
    await client.close()
  }
})
