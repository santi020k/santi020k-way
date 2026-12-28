import assert from 'node:assert/strict'

const origin = 'https://way.santi020k.com'

const checkRoute = async path => {
  const response = await fetch(new URL(path, origin), { signal: AbortSignal.timeout(15000) })

  assert.equal(response.status, 200, `Public route failed: ${path}`)

  const body = await response.text()

  assert.ok(body.includes(path === '/sitemap.xml' ? '<urlset' : 'The santi020k Way'))
}

await Promise.all(['/', '/standards/', '/start/', '/architecture/', '/skills/', '/workflow/', '/ecosystem/', '/changelog/', '/sitemap.xml'].map(checkRoute))

const response = await fetch(`${origin}/version.json?revision=${process.env.GITHUB_SHA}`, { cache: 'no-store', signal: AbortSignal.timeout(15000) })

assert.equal(response.status, 200)

assert.equal((await response.json()).commit, process.env.GITHUB_SHA)

console.log('Public routes and deployed revision verified.')
