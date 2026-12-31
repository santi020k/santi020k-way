import assert from 'node:assert/strict'

import { smokeMcp } from './lib/mcp-smoke.mjs'

const origin = 'https://way.santi020k.com'

const checkRoute = async path => {
  const response = await fetch(new URL(path, origin), { signal: AbortSignal.timeout(15000) })

  assert.equal(response.status, 200, `Public route failed: ${path}`)

  const body = await response.text()

  assert.ok(body.includes(path === '/sitemap.xml' ? '<urlset' : 'The santi020k Way'))
}

await Promise.all(['/', '/standards/', '/start/', '/projects/', '/architecture/', '/skills/', '/workflow/', '/ecosystem/', '/changelog/', '/sitemap.xml'].map(checkRoute))

const response = await fetch(`${origin}/version.json?revision=${process.env.GITHUB_SHA}`, { cache: 'no-store', signal: AbortSignal.timeout(15000) })

assert.equal(response.status, 200)

assert.equal((await response.json()).commit, process.env.GITHUB_SHA)

// The Worker and assets deploy together, so the revision check above also covers the MCP endpoint.
const mcp = await smokeMcp({ origin })

console.log(`Public routes, deployed revision and MCP tools (${mcp.tools}, protocol ${mcp.protocol}) verified.`)
