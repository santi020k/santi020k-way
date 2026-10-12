import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readdir, readFile } from 'node:fs/promises'

import { publishMarketplace } from './lib/marketplace-publication.mjs'

assert.equal(process.env.GITHUB_ACTIONS, 'true', 'Marketplace publication requires GitHub Actions.')

assert.equal(process.env.GITHUB_REF, 'refs/heads/main', 'Marketplace publication requires merged main.')

assert.ok(process.env.GH_TOKEN, 'Marketplace publication requires the workflow token.')

assert.equal(process.env.GITHUB_REPOSITORY, 'santi020k/santi020k-way', 'Unexpected marketplace repository.')

const commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()

assert.equal(commit, process.env.GITHUB_SHA, 'Checkout differs from workflow revision.')

const pkg = JSON.parse(await readFile('packages/way/package.json', 'utf8'))

assert.match(pkg.version, /^\d+\.\d+\.\d+$/u)

const refs = execFileSync('git', ['ls-remote', '--tags', 'origin', `refs/tags/v${pkg.version}`, `refs/tags/v${pkg.version}^{}`], { encoding: 'utf8' }).trim().split('\n')
const tagCommit = refs.find(line => line.endsWith('^{}')) ?? refs[0]

assert.equal(tagCommit?.split(/\s/u)[0], commit, 'Published version tag differs from workflow commit.')

const request = async (method, path, body) => {
  const response = await fetch(`https://api.github.com/repos/${process.env.GITHUB_REPOSITORY}/${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${process.env.GH_TOKEN}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json',
      'X-GitHub-Api-Version': '2022-11-28'
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(30_000)
  })

  if (method === 'GET' && response.status === 404) return undefined

  if (!response.ok) throw new Error(`Marketplace API ${method} failed (HTTP ${response.status}).`)

  return response.json()
}

const release = await request('GET', `releases/tags/v${pkg.version}`)

assert.ok(release && !release.draft && !release.prerelease, 'A published stable release must precede marketplace distribution.')

const files = []
const directory = new URL('../packages/plugin/dist/marketplace/', import.meta.url)

const collect = async (folder, prefix = '') => {
  for (const entry of await readdir(folder, { withFileTypes: true })) {
    const path = `${prefix}${entry.name}`
    const url = new URL(entry.name, folder)

    if (entry.isDirectory()) await collect(new URL(`${entry.name}/`, folder), `${path}/`)
    else {
      assert.ok(entry.isFile(), 'Marketplace contains an unsupported file type.')

      const bytes = await readFile(url)
      const content = new TextDecoder('utf-8', { fatal: true }).decode(bytes)

      files.push([path, content])
    }
  }
}

await collect(directory)

assert.ok(files.some(([path]) => path === '.agents/plugins/marketplace.json'))

assert.ok(files.some(([path]) => path === '.claude-plugin/marketplace.json'))

const result = await publishMarketplace({ request, files, version: pkg.version, commit })

console.log(`Marketplace ${result.status} at ${result.commit}.`)
