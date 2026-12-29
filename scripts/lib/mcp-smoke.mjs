import assert from 'node:assert/strict'

// Public, generic topics only. The smoke check never sends repository, user or credential data.
export const smokeCalls = {
  search: { name: 'search_standards', arguments: { query: 'lint warnings', limit: 3 } },
  read: { name: 'read_standard', arguments: { id: 'core', limit: 200 } },
  guidance: { name: 'repository_guidance', arguments: { task: 'publish a package release', kind: 'library' } },
  rejected: { name: 'search_standards', arguments: { query: 'user@example.com' } }
}

export const expectedTools = ['read_standard', 'repository_guidance', 'search_standards']
const projectKinds = ['library', 'website', 'native', 'service', 'other']
const requestedProtocol = '2025-06-18'

const isObject = value => typeof value === 'object' && value !== null && !Array.isArray(value)

// Streamable HTTP may answer with JSON or a short event stream; accept both.
const parseMessage = (body, contentType, id) => {
  if (!contentType.includes('text/event-stream')) return JSON.parse(body)

  const messages = body
    .split(/\r?\n/u)
    .filter(line => line.startsWith('data:'))
    .map(line => JSON.parse(line.slice(5).trim()))

  return messages.find(message => isObject(message) && message.id === id) ?? messages.at(-1)
}

const toolPayload = (result, name) => {
  assert.ok(isObject(result), `${name}: missing result`)
  assert.ok(Array.isArray(result.content), `${name}: missing content`)

  const [first] = result.content

  assert.ok(isObject(first) && first.type === 'text' && typeof first.text === 'string', `${name}: expected text content`)

  // Validation errors carry plain text; successful results are JSON documents.
  return result.isError === true ? { isError: true, payload: null } : { isError: false, payload: JSON.parse(first.text) }
}

export const checkToolList = result => {
  assert.ok(isObject(result) && Array.isArray(result.tools), 'tools/list: missing tools')

  const tools = new Map(result.tools.map(tool => [tool.name, tool]))

  assert.deepEqual([...tools.keys()].sort(), expectedTools, 'tools/list: unexpected tool set')

  for (const tool of tools.values()) {
    assert.equal(tool.annotations?.readOnlyHint, true, `${tool.name}: must be read-only`)
    assert.equal(tool.annotations?.destructiveHint, false, `${tool.name}: must not be destructive`)
    assert.equal(tool.inputSchema?.type, 'object', `${tool.name}: expected an object input schema`)
  }

  const property = (name, field) => tools.get(name)?.inputSchema?.properties?.[field]

  assert.equal(property('search_standards', 'query')?.type, 'string', 'search_standards: missing query')
  assert.ok(!('pattern' in (property('search_standards', 'query') ?? {})), 'search_standards: query must not publish a pattern')
  assert.equal(property('read_standard', 'id')?.type, 'string', 'read_standard: missing id')
  assert.equal(property('repository_guidance', 'task')?.type, 'string', 'repository_guidance: missing task')
  assert.deepEqual(
    [...(property('repository_guidance', 'kind')?.enum ?? [])].sort(),
    [...projectKinds].sort(),
    'repository_guidance: unexpected repository kinds'
  )
}

export const checkSearch = ({ isError, payload }, { origin }) => {
  assert.equal(isError, false, 'search_standards: returned an error')
  assert.ok(isObject(payload), 'search_standards: invalid payload')
  assert.equal(payload.query, smokeCalls.search.arguments.query, 'search_standards: query not echoed')
  assert.ok(Number.isInteger(payload.total) && payload.total > 0, 'search_standards: no matches')
  assert.ok(Array.isArray(payload.results) && payload.results.length > 0, 'search_standards: no results')
  assert.ok(payload.results.length <= smokeCalls.search.arguments.limit, 'search_standards: limit ignored')
  assert.equal(payload.results[0].id, 'quality', 'search_standards: lint warnings should rank the quality standard first')

  let previous = Number.POSITIVE_INFINITY

  for (const result of payload.results) {
    assert.ok(typeof result.score === 'number' && result.score > 0 && result.score <= previous, `search_standards: ${result.id} is out of order`)
    previous = result.score
    assert.equal(result.url, `${origin}/standards/${result.id}/`, `search_standards: ${result.id} has an unexpected URL`)
    assert.ok(Array.isArray(result.matched) && result.matched.length > 0, `search_standards: ${result.id} has no matched words`)
    assert.ok(typeof result.excerpt === 'string' && result.excerpt.length > 0, `search_standards: ${result.id} has no excerpt`)

    const excerpt = result.excerpt.toLowerCase()

    assert.ok(
      result.excerpt === result.summary || result.matched.some(word => excerpt.includes(word)),
      `search_standards: ${result.id} excerpt does not contain a matched word`
    )
  }
}

export const checkRead = ({ isError, payload }) => {
  const { limit } = smokeCalls.read.arguments

  assert.equal(isError, false, 'read_standard: returned an error')
  assert.ok(isObject(payload), 'read_standard: invalid payload')
  assert.equal(payload.id, 'core', 'read_standard: unexpected standard')
  assert.equal(payload.offset, 0, 'read_standard: unexpected offset')
  assert.ok(typeof payload.content === 'string' && payload.content.length > 0, 'read_standard: empty content')
  assert.ok(payload.content.length <= limit, 'read_standard: page exceeds the limit')
  assert.ok(Number.isInteger(payload.length) && payload.length >= payload.content.length, 'read_standard: invalid length')
  assert.equal(payload.nextOffset, payload.length > payload.content.length ? payload.content.length : null, 'read_standard: invalid nextOffset')
  assert.match(String(payload.contentHash), /^[a-f0-9]{64}$/u, 'read_standard: missing content hash')
}

export const checkGuidance = ({ isError, payload }) => {
  const { task, kind } = smokeCalls.guidance.arguments

  assert.equal(isError, false, 'repository_guidance: returned an error')
  assert.ok(isObject(payload), 'repository_guidance: invalid payload')
  assert.equal(payload.task, task, 'repository_guidance: task not echoed')
  assert.equal(payload.kind, kind, 'repository_guidance: kind not echoed')
  assert.equal(payload.matched, true, 'repository_guidance: task did not match the catalog')
  assert.ok(Array.isArray(payload.recommendations) && payload.recommendations.length > 0, 'repository_guidance: no recommendations')
  assert.ok(payload.recommendations.some(item => item.id === 'release'), 'repository_guidance: release standard missing')

  const texts = []

  for (const [position, item] of payload.recommendations.entries()) {
    assert.equal(item.rank, position + 1, `repository_guidance: ${item.id} has an unexpected rank`)
    assert.ok(Array.isArray(item.practices) && item.practices.length > 0, `repository_guidance: ${item.id} has no practices`)

    for (const practice of item.practices) {
      assert.ok(typeof practice.text === 'string' && practice.text.length > 0, `repository_guidance: ${item.id} has an empty practice`)
      texts.push(practice.text)
    }
  }

  assert.equal(new Set(texts).size, texts.length, 'repository_guidance: repeated practices')
  assert.deepEqual(
    payload.nextSteps,
    payload.recommendations.map(item => `read_standard({"id":"${item.id}"})`),
    'repository_guidance: next steps do not follow the recommendations'
  )
}

// The SDK may report invalid input as a tool error result or as a JSON-RPC error; both reject it.
export const checkRejected = ({ isError }) => {
  assert.equal(isError, true, 'search_standards: private-looking input must be rejected')
}

/**
 * Exercise the deployed MCP endpoint: initialize, tools/list and every tool with public topics.
 * Each request has its own timeout and the whole check shares one deadline.
 */
export const smokeMcp = async ({ origin, fetch: request = globalThis.fetch, timeout = 15000, deadline = 60000 }) => {
  const endpoint = new URL('/mcp', origin)
  const overall = AbortSignal.timeout(deadline)
  let nextId = 1
  let protocol = null

  const post = async (method, params, { notification = false, allowError = false } = {}) => {
    const id = notification ? undefined : nextId++
    const headers = { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }

    if (protocol) headers['mcp-protocol-version'] = protocol

    const response = await request(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({ jsonrpc: '2.0', ...(id === undefined ? {} : { id }), method, ...(params ? { params } : {}) }),
      signal: AbortSignal.any([AbortSignal.timeout(timeout), overall])
    })
    const body = await response.text()

    if (notification) {
      assert.ok(response.status === 202 || response.status === 200, `${method}: unexpected status ${response.status}`)

      return null
    }

    assert.equal(response.status, 200, `${method}: unexpected status ${response.status}`)
    assert.equal(response.headers.get('cache-control'), 'no-store', `${method}: responses must not be cached`)

    const message = parseMessage(body, response.headers.get('content-type') ?? '', id)

    assert.ok(isObject(message) && message.jsonrpc === '2.0', `${method}: invalid JSON-RPC response`)
    assert.equal(message.id, id, `${method}: mismatched response id`)

    if (allowError && isObject(message.error)) return { isError: true, content: [{ type: 'text', text: String(message.error.message) }] }

    assert.ok(!('error' in message), `${method}: ${JSON.stringify(message.error)}`)

    return message.result
  }

  const initialized = await post('initialize', {
    protocolVersion: requestedProtocol,
    capabilities: {},
    clientInfo: { name: 'way-smoke', version: '1.0.0' }
  })

  assert.ok(isObject(initialized), 'initialize: missing result')
  assert.equal(initialized.serverInfo?.name, 'santi020k-way', 'initialize: unexpected server')
  assert.ok(isObject(initialized.capabilities?.tools), 'initialize: tools capability missing')
  assert.equal(typeof initialized.protocolVersion, 'string', 'initialize: missing protocol version')
  protocol = initialized.protocolVersion

  await post('notifications/initialized', undefined, { notification: true })

  checkToolList(await post('tools/list', {}))

  const call = async key =>
    toolPayload(await post('tools/call', smokeCalls[key], { allowError: key === 'rejected' }), smokeCalls[key].name)

  checkSearch(await call('search'), { origin: new URL(origin).origin })
  checkRead(await call('read'))
  checkGuidance(await call('guidance'))
  checkRejected(await call('rejected'))

  return { protocol, tools: expectedTools.length }
}
