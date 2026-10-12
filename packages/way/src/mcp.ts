import { serveStdio } from '@modelcontextprotocol/server/stdio'

import { createServer } from './mcp-server.js'

export { createServer } from './mcp-server.js'

export const runMcp = (): void => {
  serveStdio(() => createServer())
}
