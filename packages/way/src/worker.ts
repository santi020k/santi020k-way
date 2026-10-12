import { handleMcpRequest } from './http.js'

export interface WorkerEnvironment {
  ASSETS: { fetch(request: Request): Promise<Response> }
}

export default {
  fetch(request: Request, environment: WorkerEnvironment): Promise<Response> {
    const path = new URL(request.url).pathname

    if (path === '/mcp') return handleMcpRequest(request)

    if (path.startsWith('/mcp/'))
      return Promise.resolve(new Response('Not found', { status: 404 }))

    return environment.ASSETS.fetch(request)
  }
}
