import assert from 'node:assert/strict'
import { test } from 'node:test'

import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'

import { readCatalog } from '../dist/catalog.js'
import { handleMcpRequest } from '../dist/http.js'
import worker from '../dist/worker.js'

const endpoint = new URL('https://way.santi020k.com/mcp')

const requestFor = (url: string | URL | Request, init?: RequestInit): Request => {
  const request = new Request(url, init)

  request.headers.set('Host', new URL(request.url).host)

  return request
}

await test('HTTP MCP exposes the same bounded public catalog without sessions', async () => {
  const client = new Client({ name: 'way-http-test', version: '1.0.0' })

  const transport = new StreamableHTTPClientTransport(endpoint, {
    fetch: (url, init) => handleMcpRequest(requestFor(url, init))
  })

  try {
    await client.connect(transport)

    const tools = await client.listTools()

    assert.deepEqual(tools.tools.map(tool => tool.name).sort(), ['catalog_info', 'get_standard', 'search_standards'])

    assert.ok(tools.tools.every(tool => tool.annotations?.readOnlyHint && !tool.annotations.destructiveHint))

    const info = await client.callTool({ name: 'catalog_info', arguments: {} })
    const text = info.content.find(item => item.type === 'text')

    assert.ok(text?.type === 'text')

    const catalog = readCatalog()

    assert.deepEqual(JSON.parse(text.text), {
      version: catalog.version,
      hash: catalog.hash,
      entries: catalog.entries.map(({ id, title, scope }) => ({ id, title, scope }))
    })

    const search = await client.callTool({ name: 'search_standards', arguments: { query: 'design', limit: 2 } })

    assert.ok(search.content.some(item => item.type === 'text' && item.text.includes('Design and brand')))

    const read = await client.callTool({ name: 'get_standard', arguments: { id: 'design' } })

    assert.ok(read.content.some(item => item.type === 'text' && item.text.includes('contentHash')))

    const missing = await client.callTool({ name: 'get_standard', arguments: { id: '../../etc/passwd' } })

    assert.equal(missing.isError, true)

    const invalid = await client.callTool({ name: 'search_standards', arguments: { query: '', limit: 21 } })

    assert.equal(invalid.isError, true)

    assert.equal(transport.sessionId, undefined)
  } finally {
    await client.close()
  }
})

await test('HTTP rejects untrusted hosts and browser origins before handling input', async () => {
  for (const request of [
    requestFor('https://evil.example/mcp', { method: 'POST', body: '{}' }),
    requestFor(endpoint, { method: 'POST', headers: { Origin: 'https://evil.example' }, body: '{}' })
  ]) assert.equal((await handleMcpRequest(request)).status, 403)
})

await test('HTTP bounds declared and streamed request bodies and rejects malformed JSON', async () => {
  const large = 'x'.repeat(32_769)

  for (const headers of [{}, { 'Content-Length': String(large.length) }]) {
    const response = await handleMcpRequest(requestFor(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', ...headers },
      body: large
    }))

    assert.equal(response.status, 413)
  }

  const malformed = await handleMcpRequest(requestFor(endpoint, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' }, body: '{'
  }))

  assert.equal(malformed.status, 400)

  assert.equal(malformed.headers.get('Cache-Control'), 'no-store')
})

await test('Worker routes only the exact MCP endpoint and preserves static assets', async () => {
  const assets = { ASSETS: { fetch: () => Promise.resolve(new Response('static page')) } }

  assert.equal(await (await worker.fetch(requestFor('https://way.santi020k.com/standards/'), assets)).text(), 'static page')

  assert.equal((await worker.fetch(requestFor('https://way.santi020k.com/mcp/unknown'), assets)).status, 404)

  for (const method of ['GET', 'DELETE'])
    assert.equal((await worker.fetch(requestFor(endpoint, { method }), assets)).status, 405)
})

await test('HTTP supports legacy stateless clients without allocating a session', async () => {
  const response = await handleMcpRequest(requestFor(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      'MCP-Protocol-Version': '2025-06-18'
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} })
  }))

  assert.equal(response.status, 200)

  assert.equal(response.headers.get('Mcp-Session-Id'), null)

  assert.ok((await response.text()).includes('catalog_info'))
})
