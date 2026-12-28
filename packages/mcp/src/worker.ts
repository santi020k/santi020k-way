import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/server'

import { createServer } from './server.ts'

interface Environment {
  ASSETS: { fetch: (request: Request) => Promise<Response> }
  WAY_LIMIT?: {
    limit: (input: { key: string }) => Promise<{ success: boolean }>
  }
  WAY_OPENAI_CHALLENGE?: string
}

const maxBytes = 32 * 1024
const allowedOrigins = new Set([
  'https://way.santi020k.com',
  'https://chatgpt.com',
  'https://platform.openai.com'
])

const error = (
  status: number,
  message: string,
  headers: Record<string, string> = {}
) =>
  Response.json(
    { jsonrpc: '2.0', id: null, error: { code: -32000, message } },
    {
      status,
      headers: { 'cache-control': 'no-store', ...headers }
    }
  )

// Bound streamed bodies as well as requests with a declared length.
const readBody = async (request: Request) => {
  const reader = request.body?.getReader()

  if (!reader) return ''

  const decoder = new TextDecoder('utf-8', { fatal: true })
  let size = 0
  let data = ''

  const read = async (): Promise<string | null> => {
    const part = await reader.read()

    if (part.done) return data + decoder.decode()

    size += part.value.byteLength
    if (size > maxBytes) {
      await reader.cancel()

      return null
    }
    data += decoder.decode(part.value, { stream: true })

    return read()
  }

  return read()
}

export default {
  async fetch(request: Request, env: Environment): Promise<Response> {
    const { pathname } = new URL(request.url)

    if (
      pathname === '/.well-known/openai-apps-challenge' &&
      request.method === 'GET'
    )
      return new Response(env.WAY_OPENAI_CHALLENGE ?? '', {
        status: env.WAY_OPENAI_CHALLENGE ? 200 : 404,
        headers: { 'content-type': 'text/plain', 'cache-control': 'no-store' }
      })

    if (pathname !== '/mcp' && pathname !== '/mcp/')
      return env.ASSETS.fetch(request)

    const origin = request.headers.get('origin')

    if (origin !== null && !allowedOrigins.has(origin))
      return error(403, 'Invalid origin.')
    if (request.method !== 'POST')
      return error(405, 'Use POST.', { allow: 'POST' })

    try {
      const key = request.headers.get('cf-connecting-ip') ?? 'local'

      if (!env.WAY_LIMIT) return error(503, 'Rate limiting unavailable.')
      if (!(await env.WAY_LIMIT.limit({ key })).success)
        return error(429, 'Try again later.', { 'retry-after': '60' })
    } catch {
      return error(503, 'Rate limiting unavailable.')
    }

    if (
      request.headers
        .get('content-type')
        ?.split(';')[0]
        ?.trim()
        .toLowerCase() !== 'application/json'
    )
      return error(415, 'Use application/json.')

    if (Number(request.headers.get('content-length')) > maxBytes)
      return error(413, 'Request too large.')

    let body: string | null

    try {
      body = await readBody(request)
    } catch {
      return error(400, 'Invalid request body.')
    }

    if (body === null) return error(413, 'Request too large.')

    const server = createServer()
    const transport = new WebStandardStreamableHTTPServerTransport({
      enableJsonResponse: true
    })

    try {
      await server.connect(transport)

      const response = await transport.handleRequest(
        new Request(request.url, {
          method: 'POST',
          headers: request.headers,
          body,
          signal: request.signal
        })
      )
      const headers = new Headers(response.headers)

      headers.set('cache-control', 'no-store')
      headers.set('x-content-type-options', 'nosniff')

      return new Response(response.body, { status: response.status, headers })
    } catch {
      return error(500, 'MCP request failed.')
    } finally {
      await server.close()
    }
  }
}
