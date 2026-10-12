import assert from 'node:assert/strict'

import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'

import { readCatalog } from '../dist/catalog.js'

export const exerciseHttpEndpoint = async (endpoint: URL): Promise<void> => {
  const client = new Client({ name: 'way-deployment-smoke', version: '1.0.0' })

  try {
    await client.connect(new StreamableHTTPClientTransport(endpoint, {
      fetch: (url, init) => fetch(url, { ...init, signal: AbortSignal.timeout(15_000) })
    }))

    const info = await client.callTool({ name: 'catalog_info', arguments: {} })
    const text = info.content.find(item => item.type === 'text')

    assert.ok(text?.type === 'text', 'Remote catalog did not return text.')

    const actual: unknown = JSON.parse(text.text)
    const catalog = readCatalog()

    assert.deepEqual(actual, {
      version: catalog.version,
      hash: catalog.hash,
      entries: catalog.entries.map(({ id, title, scope }) => ({ id, title, scope }))
    }, 'Deployed MCP catalog does not match the release.')
  } finally {
    await client.close()
  }
}
