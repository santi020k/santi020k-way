import { McpServer } from '@modelcontextprotocol/server'
import type { CallToolResult } from '@modelcontextprotocol/server'
import { readCatalog } from '@santi020k/way/catalog'
import type { Standard } from '@santi020k/way/catalog'
import * as z from 'zod'

// The catalog is bundled with @santi020k/way. Parsing it once keeps every tool call free of I/O.
const catalog = readCatalog()

const siteUrl = 'https://way.santi020k.com/standards/'
const standardUrl = (id: string): string =>
  `${siteUrl}${encodeURIComponent(id)}/`

const searchLimit = { default: 5, max: 10 }
const pageLimit = { default: 4000, max: 8000 }
const excerptRadius = { before: 100, after: 180 }
const guidanceEntries = 5
const practicesPerEntry = 3
const practiceLength = 280

const stopWords = new Set([
  'a',
  'an',
  'and',
  'are',
  'as',
  'at',
  'be',
  'by',
  'do',
  'for',
  'from',
  'how',
  'i',
  'in',
  'into',
  'is',
  'it',
  'its',
  'me',
  'my',
  'of',
  'on',
  'or',
  'our',
  'should',
  'so',
  'that',
  'the',
  'this',
  'to',
  'up',
  'use',
  'we',
  'what',
  'when',
  'which',
  'with',
  'you',
  'your'
])

const tokenize = (text: string): string[] =>
  (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter(
    token => token.length > 1 && !stopWords.has(token)
  )

const uniqueTokens = (text: string): string[] => [...new Set(tokenize(text))]

// Inputs are topic words only. Reject shapes that usually carry private data: emails, URLs, paths, and secrets.
const privatePatterns: { pattern: RegExp; message: string }[] = [
  { pattern: /@/u, message: 'Do not include email addresses or handles.' },
  { pattern: /:\/\/|\bwww\./iu, message: 'Do not include URLs.' },
  {
    pattern: /(?:^|\s)(?:\/|~|\.\.?\/)/u,
    message: 'Do not include file system paths.'
  },
  {
    pattern: /[A-Za-z0-9_-]{32,}/u,
    message: 'Do not include tokens, keys, or other secrets.'
  },
  {
    pattern: /\d{6,}/u,
    message: 'Do not include identifiers, phone numbers, or account numbers.'
  }
]

const topicText = (max: number) =>
  z
    .string()
    .trim()
    .min(2)
    .max(max)
    // Enforced at runtime only: `.regex` would publish a Unicode property
    // escape as JSON Schema `pattern`, which some directory validators reject.
    .superRefine((value, context) => {
      if (!/^[\p{L}\p{N}\s.,;!?'"()/&+#_-]+$/u.test(value))
        context.addIssue({
          code: 'custom',
          message: 'Use plain public topic words only.'
        })

      for (const { pattern, message } of privatePatterns) {
        if (pattern.test(value)) context.addIssue({ code: 'custom', message })
      }

      if (tokenize(value).length === 0)
        context.addIssue({
          code: 'custom',
          message: 'Include at least one topic word.'
        })
    })

const projectKinds = [
  'library',
  'website',
  'native',
  'service',
  'other'
] as const

type ProjectKind = (typeof projectKinds)[number]

// Practical defaults per project kind: preferred standards and extra topic words that sharpen ranking.
const kindProfiles: Record<ProjectKind, { ids: string[]; terms: string[] }> = {
  library: {
    ids: ['packages', 'quality', 'release', 'presentation', 'architecture'],
    terms: ['package', 'publication', 'api', 'readme', 'tests']
  },
  website: {
    ids: ['design', 'packages', 'quality', 'release'],
    terms: ['website', 'astro', 'accessibility', 'theme', 'deploy']
  },
  native: {
    ids: ['release', 'quality', 'presentation'],
    terms: ['native', 'tagged', 'artifacts', 'signing', 'tests']
  },
  service: {
    ids: ['architecture', 'release', 'quality', 'core'],
    terms: ['service', 'contracts', 'deploy', 'security', 'data']
  },
  other: { ids: ['core'], terms: [] }
}

const weights = { title: 6, tags: 5, summary: 3, body: 1, bodyCap: 5 }

interface IndexedStandard {
  entry: Standard
  title: Set<string>
  tags: Set<string>
  summary: Set<string>
  body: Map<string, number>
}

const countTokens = (text: string): Map<string, number> => {
  const counts = new Map<string, number>()

  for (const token of tokenize(text))
    counts.set(token, (counts.get(token) ?? 0) + 1)

  return counts
}

const index: IndexedStandard[] = catalog.entries.map(entry => ({
  entry,
  title: new Set(tokenize(entry.title)),
  tags: new Set(entry.tags.flatMap(tag => tokenize(tag))),
  summary: new Set(tokenize(entry.summary)),
  body: countTokens(entry.content)
}))

const byId = new Map(index.map(item => [item.entry.id, item]))

// Exact matches score fully; longer query words also match their inflections ("release" -> "releases").
const matches = (candidate: string, query: string): boolean =>
  candidate === query || (query.length >= 4 && candidate.startsWith(query))

const inSet = (tokens: Set<string>, query: string): boolean => {
  if (tokens.has(query)) return true

  for (const token of tokens) if (matches(token, query)) return true

  return false
}

const bodyCount = (body: Map<string, number>, query: string): number => {
  let total = 0

  for (const [token, count] of body) if (matches(token, query)) total += count

  return total
}

interface Scored {
  item: IndexedStandard
  score: number
  matched: string[]
}

const scoreEntry = (
  item: IndexedStandard,
  queryTokens: string[],
  termWeight = 1
): Scored => {
  let score = 0
  const matched: string[] = []

  for (const query of queryTokens) {
    let tokenScore = 0

    if (inSet(item.title, query)) tokenScore += weights.title
    if (inSet(item.tags, query)) tokenScore += weights.tags
    if (inSet(item.summary, query)) tokenScore += weights.summary

    tokenScore +=
      Math.min(bodyCount(item.body, query), weights.bodyCap) * weights.body

    if (tokenScore > 0) {
      matched.push(query)
      score += tokenScore * termWeight
    }
  }

  return { item, score, matched }
}

const compareScored = (left: Scored, right: Scored): number =>
  right.score - left.score ||
  left.item.entry.id.localeCompare(right.item.entry.id, 'en')

const collapse = (text: string): string => text.replaceAll(/\s+/gu, ' ').trim()

const truncate = (text: string, max: number): string =>
  text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`

const findToken = (lowerText: string, token: string): number => {
  const escaped = token.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')
  const match = new RegExp(`(?<![\\p{L}\\p{N}])${escaped}`, 'u').exec(lowerText)

  return match?.index ?? -1
}

const excerptFor = (entry: Standard, queryTokens: string[]): string => {
  const lower = entry.content.toLowerCase()
  let position = -1

  for (const token of queryTokens) {
    const found = findToken(lower, token)

    if (found >= 0 && (position < 0 || found < position)) position = found
  }

  if (position < 0) return entry.summary

  let start = Math.max(0, position - excerptRadius.before)
  let end = Math.min(entry.content.length, position + excerptRadius.after)

  if (start > 0) {
    const space = entry.content.indexOf(' ', start)

    if (space >= 0 && space < position) start = space + 1
  }

  if (end < entry.content.length) {
    const space = entry.content.lastIndexOf(' ', end)

    if (space > position) end = space
  }

  return `${start > 0 ? '…' : ''}${collapse(entry.content.slice(start, end))}${end < entry.content.length ? '…' : ''}`
}

const describe = (entry: Standard) => ({
  id: entry.id,
  title: entry.title,
  summary: entry.summary,
  kind: entry.kind,
  status: entry.status,
  tags: entry.tags,
  url: standardUrl(entry.id)
})

const textResult = (value: unknown): CallToolResult => ({
  content: [{ type: 'text', text: JSON.stringify(value) }]
})

const errorResult = (message: string): CallToolResult => ({
  content: [
    {
      type: 'text',
      text: JSON.stringify({
        error: message,
        availableIds: catalog.entries.map(entry => entry.id)
      })
    }
  ],
  isError: true
})

interface Practice {
  section: string | null
  text: string
}

const stripMarkdown = (text: string): string =>
  collapse(
    text
      .replaceAll(/!?\[([^\]]*)\]\([^)]*\)/gu, '$1')
      .replaceAll(/\*\*|__/gu, '')
  )

// Bullet and numbered items are the actionable parts of each standard. Continuation lines are joined.
const practicesFor = (entry: Standard): Practice[] => {
  const practices: Practice[] = []
  let section: string | null = null
  let current: string[] | null = null
  let inFence = false

  const flush = (): void => {
    if (current) {
      const text = stripMarkdown(current.join(' '))

      if (text.length > 0) practices.push({ section, text })
    }

    current = null
  }

  for (const line of entry.content.split(/\r?\n/u)) {
    if (/^\s*(?:```|~~~)/u.test(line)) {
      flush()
      inFence = !inFence
      continue
    }

    if (inFence) continue

    const heading = /^#{1,6}\s+(.*)$/u.exec(line)

    if (heading) {
      flush()
      section = stripMarkdown(heading[1] ?? '') || null
      continue
    }

    const bullet = /^\s*(?:[-*+]|\d+[.)])\s+(.*)$/u.exec(line)

    if (bullet) {
      flush()
      current = [bullet[1] ?? '']
      continue
    }

    if (current && line.trim() !== '' && /^\s+/u.test(line))
      current.push(line.trim())
    else flush()
  }

  flush()

  return practices
}

const practicesById = new Map(
  catalog.entries.map(entry => [entry.id, practicesFor(entry)])
)

const rankPractices = (id: string, queryTokens: string[]): Practice[] => {
  const practices = practicesById.get(id) ?? []

  const ranked = practices
    .map((practice, position) => {
      const tokens = new Set(
        tokenize(`${practice.section ?? ''} ${practice.text}`)
      )
      const score = queryTokens.filter(query => inSet(tokens, query)).length

      return { practice, position, score }
    })
    .filter(candidate => candidate.score > 0)
    .sort(
      (left, right) =>
        right.score - left.score || left.position - right.position
    )
    .map(candidate => candidate.practice)

  const chosen = ranked.length > 0 ? ranked : practices

  return chosen
    .slice(0, practicesPerEntry)
    .map(practice => ({
      section: practice.section,
      text: truncate(practice.text, practiceLength)
    }))
}

const annotations = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false
} as const

const searchInputSchema = z.strictObject({
  query: topicText(200).describe(
    'Public topic words to search for, such as "release tags" or "accessibility".'
  ),
  limit: z
    .int()
    .min(1)
    .max(searchLimit.max)
    .optional()
    .describe(
      `Maximum results, 1-${searchLimit.max}. Defaults to ${searchLimit.default}.`
    )
})

const readInputSchema = z.strictObject({
  id: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u, 'Use a catalog standard ID.')
    .describe('Catalog standard ID, for example "core".'),
  offset: z
    .int()
    .min(0)
    .optional()
    .describe('Character offset to start reading from. Defaults to 0.'),
  limit: z
    .int()
    .min(1)
    .max(pageLimit.max)
    .optional()
    .describe(
      `Maximum characters to return, 1-${pageLimit.max}. Defaults to ${pageLimit.default}.`
    )
})

const guidanceInputSchema = z.strictObject({
  task: topicText(500).describe(
    'A short public description of the task, such as "publish a package release".'
  ),
  kind: z
    .enum(projectKinds)
    .optional()
    .describe('The kind of repository the task is for.')
})

const searchStandards = ({
  query,
  limit
}: z.infer<typeof searchInputSchema>): CallToolResult => {
  const queryTokens = uniqueTokens(query)
  const max = limit ?? searchLimit.default

  const scored = index
    .map(item => scoreEntry(item, queryTokens))
    .filter(result => result.score > 0)
    .sort(compareScored)

  return textResult({
    query,
    total: scored.length,
    results: scored.slice(0, max).map(({ item, score, matched }) => ({
      ...describe(item.entry),
      score,
      matched,
      excerpt: excerptFor(item.entry, matched)
    }))
  })
}

const readStandard = ({
  id,
  offset,
  limit
}: z.infer<typeof readInputSchema>): CallToolResult => {
  const item = byId.get(id)

  if (!item) return errorResult(`Unknown standard ID "${id}".`)

  const { content } = item.entry
  const start = Math.min(offset ?? 0, content.length)
  let end = Math.min(start + (limit ?? pageLimit.default), content.length)

  // Never split a surrogate pair across pages.
  const last = content.charCodeAt(end - 1)

  if (
    end < content.length &&
    end > start + 1 &&
    last >= 0xd800 &&
    last <= 0xdbff
  )
    end += end - start === 1 ? 1 : -1

  return textResult({
    ...describe(item.entry),
    contentHash: item.entry.contentHash,
    reviewedAt: item.entry.reviewedAt,
    offset: start,
    length: content.length,
    nextOffset: end < content.length ? end : null,
    content: content.slice(start, end)
  })
}

const repositoryGuidance = ({
  task,
  kind
}: z.infer<typeof guidanceInputSchema>): CallToolResult => {
  const taskTokens = uniqueTokens(task)
  const profile = kind ? kindProfiles[kind] : undefined
  const kindTerms = (profile?.terms ?? []).filter(
    term => !taskTokens.includes(term)
  )
  const preferred = new Set(profile?.ids ?? [])

  const scored = index
    .map(item => {
      const fromTask = scoreEntry(item, taskTokens)
      const fromKind = scoreEntry(item, kindTerms, 0.5)
      const accepted = item.entry.status === 'accepted' ? 1 : 0.8
      const boost = fromTask.score > 0 && preferred.has(item.entry.id) ? 4 : 0

      return {
        item,
        score: (fromTask.score + fromKind.score) * accepted + boost,
        matched: fromTask.matched
      }
    })
    .filter(result => result.matched.length > 0)
    .sort(compareScored)
    .slice(0, guidanceEntries)

  const fallback = byId.get('core')
  const grounded =
    scored.length > 0 || !fallback
      ? scored
      : [{ item: fallback, score: 0, matched: [] }]
  const practiceTokens = [...taskTokens, ...kindTerms]

  return textResult({
    task,
    kind: kind ?? null,
    matched: scored.length > 0,
    note:
      scored.length > 0
        ? 'Recommendations come from the Way catalog. Project-specific instructions take precedence.'
        : 'No catalog entry matched the task. Here are the shared working agreements. Project-specific instructions take precedence.',
    recommendations: grounded.map(({ item, score, matched }, position) => ({
      rank: position + 1,
      id: item.entry.id,
      title: item.entry.title,
      summary: item.entry.summary,
      url: standardUrl(item.entry.id),
      score: Math.round(score * 100) / 100,
      matched,
      practices: rankPractices(item.entry.id, practiceTokens)
    })),
    nextSteps: grounded.map(
      ({ item }) => `read_standard({"id":"${item.entry.id}"})`
    )
  })
}

export const createServer = (): McpServer => {
  const server = new McpServer(
    { name: 'santi020k-way', version: '0.3.1' },
    {
      instructions:
        'Read-only access to the santi020k Way catalog of engineering standards. Inputs must be public topic words. Never send private data, credentials, paths, or URLs.'
    }
  )

  server.registerTool(
    'search_standards',
    {
      title: 'Search standards',
      description:
        'Search the Way catalog by public topic words. Ranks matches across titles, tags, summaries, and content, and returns IDs, URLs, and excerpts.',
      inputSchema: searchInputSchema,
      annotations: { title: 'Search standards', ...annotations }
    },
    searchStandards
  )

  server.registerTool(
    'read_standard',
    {
      title: 'Read standard',
      description:
        'Read the content of one Way standard by ID, paginated by characters. Use nextOffset to continue.',
      inputSchema: readInputSchema,
      annotations: { title: 'Read standard', ...annotations }
    },
    readStandard
  )

  server.registerTool(
    'repository_guidance',
    {
      title: 'Repository guidance',
      description:
        'Recommend ranked, practical Way standards for a task described in public topic words, optionally tuned for a repository kind.',
      inputSchema: guidanceInputSchema,
      annotations: { title: 'Repository guidance', ...annotations }
    },
    repositoryGuidance
  )

  return server
}
