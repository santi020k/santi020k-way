import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  Client,
  StreamableHTTPClientTransport
} from '@modelcontextprotocol/client'
import * as z from 'zod'

import worker from '../src/worker.ts'

const endpoint = new URL('https://way.santi020k.com/mcp')
const env = {
  ASSETS: { fetch: () => Promise.resolve(new Response('asset')) },
  WAY_LIMIT: { limit: () => Promise.resolve({ success: true }) }
}

const searchSchema = z.object({
  total: z.number(),
  results: z.array(
    z.object({
      id: z.string().trim(),
      summary: z.string().trim(),
      score: z.number(),
      matched: z.array(z.string().trim()),
      excerpt: z.string().trim()
    })
  )
})

const practiceSchema = z.object({
  section: z.string().trim().nullable(),
  text: z.string().trim()
})

const guidanceSchema = z.object({
  matched: z.boolean(),
  recommendations: z.array(
    z.object({
      id: z.string().trim(),
      matched: z.array(z.string().trim()),
      practices: z.array(practiceSchema)
    })
  )
})

type Guidance = z.infer<typeof guidanceSchema>

const client = new Client({ name: 'way-server-tests', version: '1.0.0' })

await client.connect(
  new StreamableHTTPClientTransport(endpoint, {
    fetch: (url, init) => worker.fetch(new Request(url, init), env)
  })
)

const callText = async (
  name: string,
  args: Record<string, unknown>
): Promise<string> => {
  const result = await client.callTool({ name, arguments: args })

  assert.ok(!result.isError, `${name} failed`)

  return (
    z.array(z.object({ text: z.string().trim() })).parse(result.content)[0]?.text ??
    ''
  )
}

const search = async (query: string, limit = 10) =>
  searchSchema.parse(
    JSON.parse(await callText('search_standards', { query, limit }))
  )

const guidance = async (task: string, kind?: string) =>
  guidanceSchema.parse(
    JSON.parse(
      await callText(
        'repository_guidance',
        kind === undefined ? { task } : { task, kind }
      )
    )
  )

const recommendation = (result: Guidance, id: string) => {
  const found = result.recommendations.find(item => item.id === id)

  assert.ok(found, `Expected a ${id} recommendation`)

  return found
}

const practiceTexts = (result: Guidance): string[] =>
  result.recommendations.flatMap(item =>
    item.practices.map(practice => practice.text)
  )

await test('phrase queries rank and excerpt the passage containing the phrase', async () => {
  const { results } = await search('keyboard navigation')
  const [top] = results

  assert.ok(top)
  assert.equal(top.id, 'way-of-working')
  assert.match(top.excerpt, /keyboard navigation/iu)
  assert.match(
    results.find(result => result.id === 'design')?.excerpt ?? '',
    /keyboard/iu
  )

  for (const [position, result] of results.entries()) {
    const excerpt = result.excerpt.toLowerCase()

    assert.ok(
      result.excerpt === result.summary ||
        result.matched.some(word => excerpt.includes(word)),
      `${result.id} excerpt should show a matched word`
    )
    assert.ok(
      position === 0 || result.score <= (results[position - 1]?.score ?? 0),
      'results are ordered by score'
    )
  }
})

await test('titles and rare words outrank incidental body mentions', async () => {
  assert.equal((await search('release tags')).results[0]?.id, 'release')
  assert.equal(
    (await search('lint warnings type checks', 1)).results[0]?.id,
    'quality'
  )
  assert.equal((await search('platypus')).total, 0)
})

const practicesFor = async (kind: string) =>
  recommendation(await guidance('release', kind), 'release').practices

await test('guidance practices follow the task and the repository kind', async () => {
  const [website, native, library] = await Promise.all([
    practicesFor('website'),
    practicesFor('native'),
    practicesFor('library')
  ])

  assert.ok(website.some(practice => /deploy/iu.test(practice.text)))
  assert.ok(native.some(practice => /sign|native/iu.test(practice.text)))
  assert.ok(library.some(practice => /package|changeset/iu.test(practice.text)))
  assert.notDeepEqual(website, native)
})

await test('guidance surfaces specific prose practices, not only list items', async () => {
  const result = await guidance('keyboard navigation', 'website')

  assert.equal(result.matched, true)
  assert.ok(
    practiceTexts(result).some(text => /keyboard navigation/iu.test(text))
  )
  assert.ok(
    recommendation(result, 'design').practices.some(practice =>
      /keyboard/iu.test(practice.text)
    )
  )
})

await test('guidance practices are distinct, bounded and never bare links', async () => {
  const cases = [
    ['verify release checks', 'service'],
    ['design change', 'website'],
    ['readme metadata', 'library'],
    ['signing artifacts', 'native']
  ] as const
  const results = await Promise.all(cases.map(async ([task, kind]) => ({ task, result: await guidance(task, kind) })))

  for (const { task, result } of results) {
    const texts = practiceTexts(result)

    assert.ok(texts.length > 0, `${task} has practices`)
    assert.equal(new Set(texts).size, texts.length, `${task} repeats a practice`)

    for (const text of texts) {
      assert.ok(text.length >= 20 && text.length <= 280, text)
      assert.doesNotMatch(text, /^\S+:\/\/\S+$/u)
    }
  }
})

await test('unmatched tasks fall back to actionable shared agreements', async () => {
  const result = await guidance('platypus')
  const [first] = result.recommendations

  assert.equal(result.matched, false)
  assert.ok(first)
  assert.equal(first.id, 'core')
  assert.equal(first.practices.length, 3)
  assert.match(first.practices[0]?.text ?? '', /^Start with/u)
})

await test('identical calls return identical results', async () => {
  const args = { task: 'publish a package release', kind: 'library' }

  assert.equal(
    await callText('repository_guidance', args),
    await callText('repository_guidance', args)
  )
  await client.close()
})
