import assert from 'node:assert/strict'
import { test } from 'node:test'

import { smokeMcp } from './mcp-smoke.mjs'

const origin = 'https://way.santi020k.com'

const tool = (name, properties) => ({
  name,
  annotations: { readOnlyHint: true, destructiveHint: false },
  inputSchema: { type: 'object', properties }
})

// A healthy deployment, reduced to the fields the smoke check validates.
const fixture = () => ({
  initialize: { protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'santi020k-way', version: '0.4.0' } },
  tools: [
    tool('search_standards', { query: { type: 'string' }, limit: { type: 'integer' } }),
    tool('read_standard', { id: { type: 'string' }, offset: { type: 'integer' }, limit: { type: 'integer' } }),
    tool('repository_guidance', { task: { type: 'string' }, kind: { type: 'string', enum: ['library', 'website', 'native', 'service', 'other'] } })
  ],
  search_standards: {
    query: 'lint warnings',
    total: 2,
    results: [
      { id: 'quality', summary: 'Zero-warning lint.', score: 30.5, matched: ['lint', 'warnings'], url: `${origin}/standards/quality/`, excerpt: 'Treat lint warnings as work to resolve.' },
      { id: 'core', summary: 'Shared defaults.', score: 4, matched: ['lint'], url: `${origin}/standards/core/`, excerpt: 'Shared defaults.' }
    ]
  },
  read_standard: { id: 'core', offset: 0, length: 500, nextOffset: 200, content: 'x'.repeat(200), contentHash: 'a'.repeat(64) },
  repository_guidance: {
    task: 'publish a package release',
    kind: 'library',
    matched: true,
    recommendations: [
      { rank: 1, id: 'release', practices: [{ section: 'Lifecycle', text: 'Use Changesets for versioned packages.' }] },
      { rank: 2, id: 'packages', practices: [{ section: null, text: 'Verify the package in a consumer.' }] }
    ],
    nextSteps: ['read_standard({"id":"release"})', 'read_standard({"id":"packages"})']
  }
})

const text = value => ({ content: [{ type: 'text', text: JSON.stringify(value) }] })

const serve = (data, { status = 200, stream = false, cache = 'no-store', requests = [] } = {}) => (url, init) => {
  const message = JSON.parse(init.body)

  requests.push({ url: String(url), headers: new Headers(init.headers), message })

  if (message.id === undefined) return new Response(null, { status: 202 })

  let result

  if (message.method === 'initialize') result = data.initialize
  else if (message.method === 'tools/list') result = { tools: data.tools }
  else if (String(message.params.arguments.query ?? '').includes('@')) result = data.rejected ?? { isError: true, content: [{ type: 'text', text: 'Do not include email addresses or handles.' }] }
  else result = text(data[message.params.name])

  const body = JSON.stringify({ jsonrpc: '2.0', id: message.id, result })

  return new Response(stream ? `event: message\ndata: ${body}\n\n` : body, {
    status,
    headers: { 'content-type': stream ? 'text/event-stream' : 'application/json', 'cache-control': cache }
  })
}

test('MCP smoke passes against the bundled Worker offline', async () => {
  const { default: worker } = await import('../../packages/mcp/src/worker.ts')
  const env = {
    ASSETS: { fetch: () => Promise.resolve(new Response('asset')) },
    WAY_LIMIT: { limit: () => Promise.resolve({ success: true }) }
  }

  const summary = await smokeMcp({ origin, fetch: (url, init) => worker.fetch(new Request(url, init), env), timeout: 5000 })

  assert.equal(summary.tools, 3)
  assert.equal(typeof summary.protocol, 'string')
})

test('MCP smoke accepts JSON and event-stream responses and sends only public topics', async () => {
  const requests = []

  await smokeMcp({ origin, fetch: serve(fixture(), { requests }) })
  await smokeMcp({ origin, fetch: serve(fixture(), { stream: true }) })

  assert.ok(requests.every(request => request.url === `${origin}/mcp`))
  assert.deepEqual(
    requests.map(request => request.message.method),
    ['initialize', 'notifications/initialized', 'tools/list', 'tools/call', 'tools/call', 'tools/call', 'tools/call']
  )
  assert.equal(requests[0].headers.get('mcp-protocol-version'), null)
  assert.ok(requests.slice(1).every(request => request.headers.get('mcp-protocol-version') === '2025-06-18'))

  const sent = requests.map(request => JSON.stringify(request.message.params ?? {}))

  // Only the deliberate rejection probe contains an email-shaped value.
  assert.equal(sent.filter(body => body.includes('@')).length, 1)
  assert.ok(sent.every(body => !/:\/\/|\/Users\/|token|secret/iu.test(body)))
})

const failures = {
  'a missing tool': data => {
    data.tools.pop()
  },
  'a destructive tool': data => {
    data.tools[0].annotations.destructiveHint = true
  },
  'a published input pattern': data => {
    data.tools[0].inputSchema.properties.query.pattern = '^.*$'
  },
  'an unexpected server': data => {
    data.initialize.serverInfo.name = 'other'
  },
  'empty search results': data => {
    data.search_standards = { query: 'lint warnings', total: 0, results: [] }
  },
  'a wrong top result': data => {
    data.search_standards.results.reverse()
  },
  'an unrelated excerpt': data => {
    data.search_standards.results[0].excerpt = 'Something else entirely.'
  },
  'an external result URL': data => {
    data.search_standards.results[0].url = 'https://example.com/quality/'
  },
  'an oversized page': data => {
    data.read_standard.content = 'x'.repeat(201)
  },
  'an inconsistent next offset': data => {
    data.read_standard.nextOffset = null
  },
  'unmatched guidance': data => {
    data.repository_guidance.matched = false
  },
  'repeated practices': data => {
    data.repository_guidance.recommendations[1].practices = data.repository_guidance.recommendations[0].practices
  },
  'empty practices': data => {
    data.repository_guidance.recommendations[1].practices = []
  },
  'accepted private input': data => {
    data.rejected = text({ query: 'user@example.com', total: 0, results: [] })
  }
}

for (const [name, mutate] of Object.entries(failures)) {
  test(`MCP smoke rejects ${name}`, async () => {
    const data = fixture()

    mutate(data)

    await assert.rejects(smokeMcp({ origin, fetch: serve(data) }), assert.AssertionError)
  })
}

test('MCP smoke rejects transport failures and cacheable responses', async () => {
  await assert.rejects(smokeMcp({ origin, fetch: serve(fixture(), { status: 500 }) }), /unexpected status 500/u)
  await assert.rejects(smokeMcp({ origin, fetch: serve(fixture(), { cache: 'public, max-age=60' }) }), /must not be cached/u)
  await assert.rejects(
    smokeMcp({
      origin,
      fetch: (url, init) => {
        const message = JSON.parse(init.body)

        return Response.json({ jsonrpc: '2.0', id: message.id, error: { code: -32603, message: 'boom' } }, { headers: { 'cache-control': 'no-store' } })
      }
    }),
    /boom/u
  )
})

// A real pending connection keeps Node alive. Bound this fake too so a missing abort fails.
const hang = (url, init) =>
  new Promise((resolve, reject) => {
    const fallback = setTimeout(() => reject(new Error('Request did not abort')), 3000)

    init.signal.addEventListener('abort', () => {
      clearTimeout(fallback)
      reject(init.signal.reason)
    }, { once: true })
  })

test('MCP smoke bounds every request with a timeout', async () => {
  await assert.rejects(smokeMcp({ origin, fetch: hang, timeout: 50 }), error => error.name === 'TimeoutError')
  await assert.rejects(smokeMcp({ origin, fetch: hang, timeout: 5000, deadline: 50 }), error => error.name === 'TimeoutError')
})
