import {
  createMcpHandler,
  hostHeaderValidationResponse,
  originValidationResponse
} from '@modelcontextprotocol/server'

import { readCatalog } from './catalog.js'
import { createServer } from './mcp-server.js'

const catalog = readCatalog()

const handler = createMcpHandler(() => createServer(catalog), {
  responseMode: 'auto',
  maxRequestBodySize: 32_768,
  maxSubscriptions: 0,
  keepAliveMs: 0
})

export const handleMcpRequest = async (request: Request): Promise<Response> => {
  const rejected =
    hostHeaderValidationResponse(request, ['way.santi020k.com', 'localhost', '127.0.0.1']) ??
    originValidationResponse(request, ['way.santi020k.com', 'chatgpt.com', 'claude.ai', 'localhost', '127.0.0.1'])

  if (rejected) return rejected

  const response = await handler.fetch(request)

  response.headers.set('Cache-Control', 'no-store')

  return response
}
