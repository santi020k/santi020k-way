import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  Client,
  StreamableHTTPClientTransport
} from '@modelcontextprotocol/client'
import * as z from 'zod'

import worker from '../src/worker.ts'

const page = (data: string) =>
  z.object({ content: z.custom<string>(value => typeof value === 'string', 'Expected standard text.') }).parse(JSON.parse(data)).content

const endpoint = new URL('https://way.santi020k.com/mcp')
const assets = { fetch: () => Promise.resolve(new Response('asset')) }
const env = {
  ASSETS: assets,
  WAY_LIMIT: { limit: () => Promise.resolve({ success: true }) }
}
const post = (body: string, headers: Record<string, string> = {}) =>
  new Request(endpoint, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      ...headers
    },
    body
  })

await test('stateless MCP works with the official client and independent calls', async t => {
  const client = new Client({ name: 'way-tests', version: '1.0.0' })
  const transport = new StreamableHTTPClientTransport(endpoint, {
    fetch: (url, init) => worker.fetch(new Request(url, init), env)
  })

  await client.connect(transport)
  t.after(() => client.close())

  const { tools } = await client.listTools()

  assert.deepEqual(tools.map(tool => tool.name).sort(), [
    'read_standard',
    'repository_guidance',
    'search_standards'
  ])
  for (const tool of tools) {
    assert.equal(tool.annotations?.readOnlyHint, true)
    assert.equal(tool.annotations?.destructiveHint, false)
  }

  for (const [name, field] of Object.entries({
    search_standards: 'query',
    repository_guidance: 'task'
  })) {
    const tool = tools.find(item => item.name === name)
    const schema = z.looseObject({ type: z.literal('string') }).parse(
      tool?.inputSchema.properties?.[field]
    )

    assert.ok(!('pattern' in schema), `${field} must not publish a pattern`)
  }

  const call = async (name: string, args: Record<string, unknown>) => {
    const result = await client.callTool({ name, arguments: args })

    assert.ok(!result.isError)

    return (
      z.array(z.object({ text: z.string().trim() })).parse(result.content)[0]
        ?.text ?? ''
    )
  }

  const [search, guide, first] = await Promise.all([
    call('search_standards', { query: 'lint warnings type checks', limit: 1 }),
    call('repository_guidance', { task: 'design change', kind: 'website' }),
    call('read_standard', { id: 'core', limit: 30 })
  ])

  assert.match(search, /"results":\[\{"id":"quality"/u)
  assert.match(search, /standards\/quality\//u)
  assert.match(guide, /"rank":1,"id":"design"/u)
  assert.match(guide, /"practices":\[\{/u)
  assert.match(first, /"nextOffset":30/u)

  const second = await call('read_standard', {
    id: 'core',
    offset: 30,
    limit: 30
  })

  assert.equal(
    page(first) + page(second),
    page(await call('read_standard', { id: 'core', limit: 60 }))
  )
  assert.match(
    await call('search_standards', { query: 'platypus' }),
    /"total":0/u
  )

  const invalid = await Promise.all([
    client.callTool({ name: 'read_standard', arguments: { id: 'missing' } }),
    client.callTool({
      name: 'search_standards',
      arguments: { query: 'user@example.com' }
    }),
    client.callTool({
      name: 'search_standards',
      arguments: { query: 'tests', limit: 200 }
    }),
    client.callTool({
      name: 'search_standards',
      arguments: { query: 'tests <script>' }
    }),
    client.callTool({
      name: 'repository_guidance',
      arguments: { task: 'design {change}', kind: 'website' }
    }),
    client.callTool({
      name: 'repository_guidance',
      arguments: { task: 'test', kind: 'unknown' }
    })
  ])

  assert.ok(invalid.every(result => result.isError))
})

await test('reject unsupported requests and protect the public endpoint', async () => {
  assert.equal((await worker.fetch(new Request(endpoint), env)).status, 405)
  assert.equal(
    (
      await worker.fetch(
        post('{}', { origin: 'https://untrusted.example' }),
        env
      )
    ).status,
    403
  )
  assert.equal(
    (await worker.fetch(post('{}', { 'content-type': 'text/plain' }), env))
      .status,
    415
  )
  assert.equal((await worker.fetch(post('x'.repeat(33000)), env)).status, 413)
  assert.equal((await worker.fetch(post('{'), env)).status, 400)
  assert.equal((await worker.fetch(post('{}'), { ASSETS: assets })).status, 503)
  assert.equal(
    (
      await worker.fetch(post('{}'), {
        ASSETS: assets,
        WAY_LIMIT: { limit: () => Promise.resolve({ success: false }) }
      })
    ).status,
    429
  )
  assert.equal(
    await (
      await worker.fetch(new Request(new URL('/skills/', endpoint)), env)
    ).text(),
    'asset'
  )
})
