import assert from 'node:assert/strict'
import { setTimeout } from 'node:timers/promises'

import { exerciseHttpEndpoint } from '../packages/way/test-support/http.ts'

const origin = 'https://way.santi020k.com'

assert.match(process.env.GITHUB_SHA ?? '', /^[a-f\d]{40}$/u, 'Smoke checks require the expected deployment commit.')

const verify = async () => {
  for (const path of ['/', '/standards/', '/start/', '/support/', '/privacy/', '/terms/', '/sitemap.xml']) {
    const response = await fetch(new URL(path, origin), { signal: AbortSignal.timeout(15_000) })

    assert.equal(response.status, 200, `Public route failed: ${path}`)

    const body = await response.text()

    assert.ok(body.includes(path === '/sitemap.xml' ? '<urlset' : 'The santi020k Way'))

    if (path !== '/sitemap.xml') {
      const canonical = `<link rel="canonical" href="${new URL(path, origin).href}">`

      assert.ok(body.includes(canonical), `Public route returned the wrong page: ${path}`)
    }
  }

  const response = await fetch(`${origin}/version.json?revision=${process.env.GITHUB_SHA}`, { cache: 'no-store', signal: AbortSignal.timeout(15_000) })

  assert.equal(response.status, 200)

  assert.equal((await response.json()).commit, process.env.GITHUB_SHA)

  await exerciseHttpEndpoint(new URL('/mcp', origin))
}

// A successful upload may precede the public edge revision. Retry a bounded number of times;
// permanent route, revision, or MCP integrity failures still fail the deployment job.
for (let attempt = 1; attempt <= 12; attempt++) {
  try {
    await verify()

    console.log('Public routes, deployed revision, and remote MCP catalog verified.')

    break
  } catch (error) {
    if (attempt === 12) throw error

    console.log(`Deployment smoke check not ready (${attempt}/12); retrying in 5 seconds.`)

    await setTimeout(5000)
  }
}
