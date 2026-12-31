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
    terms: ['package', 'changesets', 'publication', 'api', 'readme', 'tests']
  },
  website: {
    ids: ['design', 'packages', 'quality', 'release'],
    terms: [
      'website',
      'astro',
      'accessibility',
      'responsive',
      'theme',
      'deploy'
    ]
  },
  native: {
    ids: ['release', 'quality', 'presentation'],
    terms: ['native', 'tagged', 'artifact', 'signing', 'notarization', 'tests']
  },
  service: {
    ids: ['architecture', 'release', 'quality', 'core'],
    terms: ['service', 'contracts', 'deploy', 'migrations', 'security', 'data']
  },
  other: { ids: ['core'], terms: [] }
}

const weights = {
  title: 6,
  tags: 5,
  summary: 3,
  body: 1,
  bodyCap: 5,
  phrase: 4,
  bodyPhrase: 2,
  bodyPhraseCap: 3
}

interface Occurrence {
  token: string
  start: number
  end: number
}

// Same tokens as `tokenize`, with their character ranges in the original text.
const occurrencesOf = (text: string): Occurrence[] => {
  const found: Occurrence[] = []

  for (const match of text.matchAll(/[\p{L}\p{N}]+/gu)) {
    const token = match[0].toLowerCase()

    if (token.length > 1 && !stopWords.has(token))
      found.push({
        token,
        start: match.index,
        end: match.index + match[0].length
      })
  }

  return found
}

interface IndexedStandard {
  entry: Standard
  title: Set<string>
  titleTokens: string[]
  tags: Set<string>
  tagTokens: string[][]
  summary: Set<string>
  summaryTokens: string[]
  body: Map<string, number>
  bodyTokens: string[]
  occurrences: Occurrence[]
}

const countTokens = (tokens: string[]): Map<string, number> => {
  const counts = new Map<string, number>()

  for (const token of tokens) counts.set(token, (counts.get(token) ?? 0) + 1)

  return counts
}

const index: IndexedStandard[] = catalog.entries.map(entry => {
  const titleTokens = tokenize(entry.title)
  const tagTokens = entry.tags.map(tag => tokenize(tag))
  const summaryTokens = tokenize(entry.summary)
  const occurrences = occurrencesOf(entry.content)
  const bodyTokens = occurrences.map(occurrence => occurrence.token)

  return {
    entry,
    title: new Set(titleTokens),
    titleTokens,
    tags: new Set(tagTokens.flat()),
    tagTokens,
    summary: new Set(summaryTokens),
    summaryTokens,
    body: countTokens(bodyTokens),
    bodyTokens,
    occurrences
  }
})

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

type Pair = readonly [string, string]

// Adjacent query words form phrases: "keyboard navigation" should beat a page that mentions each word apart.
const pairsOf = (sequence: string[]): Pair[] => {
  const seen = new Set<string>()

  return sequence.flatMap((first, position): Pair[] => {
    const second = sequence[position + 1]
    const key = `${first} ${second ?? ''}`

    if (second === undefined || second === first || seen.has(key)) return []

    seen.add(key)

    return [[first, second]]
  })
}

const phraseCount = (tokens: string[], [first, second]: Pair): number =>
  tokens.reduce((count, token, position) => {
    const next = tokens[position + 1]

    return next !== undefined && matches(token, first) && matches(next, second)
      ? count + 1
      : count
  }, 0)

const mentions = (item: IndexedStandard, query: string): boolean =>
  inSet(item.title, query) ||
  inSet(item.tags, query) ||
  inSet(item.summary, query) ||
  bodyCount(item.body, query) > 0

// Inverse document frequency: words found in fewer standards carry more weight.
const rarity = (query: string): number => {
  const found = index.filter(item => mentions(item, query)).length

  return found === 0 ? 1 : 1 + Math.log(index.length / found)
}

interface Query {
  tokens: string[]
  pairs: Pair[]
  rarity: Map<string, number>
}

const toQuery = (tokens: string[], sequence: string[] = []): Query => ({
  tokens,
  pairs: pairsOf(sequence),
  rarity: new Map(tokens.map(token => [token, rarity(token)]))
})

const queryFor = (text: string): Query =>
  toQuery(uniqueTokens(text), tokenize(text))

interface Scored {
  item: IndexedStandard
  score: number
  matched: string[]
}

const scoreEntry = (
  item: IndexedStandard,
  query: Query,
  termWeight = 1
): Scored => {
  let score = 0
  const matched: string[] = []

  for (const token of query.tokens) {
    let tokenScore = 0

    if (inSet(item.title, token)) tokenScore += weights.title
    if (inSet(item.tags, token)) tokenScore += weights.tags
    if (inSet(item.summary, token)) tokenScore += weights.summary

    tokenScore +=
      Math.min(bodyCount(item.body, token), weights.bodyCap) * weights.body

    if (tokenScore > 0) {
      matched.push(token)
      score += tokenScore * (query.rarity.get(token) ?? 1) * termWeight
    }
  }

  for (const pair of query.pairs) {
    const inFields = [item.titleTokens, item.summaryTokens, ...item.tagTokens]
      .some(tokens => phraseCount(tokens, pair) > 0)
    const inBody = Math.min(
      phraseCount(item.bodyTokens, pair),
      weights.bodyPhraseCap
    )

    score +=
      ((inFields ? weights.phrase : 0) + inBody * weights.bodyPhrase) *
      termWeight
  }

  // Entries that cover more of the query rank above those repeating a single word.
  const coverage =
    query.tokens.length === 0 ? 0 : matched.length / query.tokens.length

  return { item, score: score * (0.5 + 0.5 * coverage), matched }
}

const compareScored = (left: Scored, right: Scored): number =>
  right.score - left.score ||
  left.item.entry.id.localeCompare(right.item.entry.id, 'en')

const round = (value: number): number => Math.round(value * 100) / 100

const collapse = (text: string): string => text.replaceAll(/\s+/gu, ' ').trim()

const truncate = (text: string, max: number): string =>
  text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`

const stripMarkdown = (text: string): string =>
  collapse(
    text
      .replaceAll(/!?\[([^\]]*)\]\([^)]*\)/gu, '$1')
      .replaceAll(/\*\*|__/gu, '')
  )

interface Hit {
  token: string
  word: string
  position: number
  start: number
  end: number
}

interface Anchor {
  score: number
  start: number
  end: number
}

// Choose the passage that covers the most distinct (and rarest) query words, preferring exact phrases.
const anchorFor = (
  item: IndexedStandard,
  query: Query,
  tokens: string[]
): Anchor | null => {
  const hits = item.occurrences.flatMap((occurrence, position): Hit[] => {
    const token = tokens.find(candidate => matches(occurrence.token, candidate))

    return token === undefined
      ? []
      : [
          {
            token,
            word: occurrence.token,
            position,
            start: occurrence.start,
            end: occurrence.end
          }
        ]
  })

  let best: Anchor | null = null

  for (const [position, first] of hits.entries()) {
    let end = position + 1

    while ((hits[end]?.end ?? Infinity) - first.start <= excerptRadius.after) end++

    const span = hits.slice(position, end)
    const distinct = new Set(span.map(hit => hit.token))
    const phrases = span.filter((hit, offset) => {
      const next = span[offset + 1]

      return (
        next?.position === hit.position + 1 &&
        query.pairs.some(
          ([left, right]) => matches(hit.word, left) && matches(next.word, right)
        )
      )
    }).length
    let score = phrases * weights.phrase

    for (const token of distinct) score += query.rarity.get(token) ?? 1

    if (best === null || score > best.score)
      best = { score, start: first.start, end: span.at(-1)?.end ?? first.end }
  }

  return best
}

const sentenceBreaks = ['. ', '\n\n', '\n- ', '\n* ']

const excerptFor = (
  item: IndexedStandard,
  query: Query,
  tokens: string[]
): string => {
  const anchor = anchorFor(item, query, tokens)
  const { content } = item.entry

  if (!anchor) return item.entry.summary

  let start = Math.max(0, anchor.start - excerptRadius.before)
  let end = Math.min(
    content.length,
    Math.max(anchor.start + excerptRadius.after, anchor.end + 40)
  )

  // Start at the beginning of the sentence or list item when it is close enough.
  const boundary = Math.max(
    ...sentenceBreaks.map(mark => {
      const found = content.lastIndexOf(mark, anchor.start - 1)

      return found < 0 ? -1 : found + mark.length
    })
  )

  if (boundary >= start && boundary <= anchor.start) start = boundary
  else if (start > 0) {
    const space = content.indexOf(' ', start)

    if (space >= 0 && space < anchor.start) start = space + 1
  }

  if (end < content.length) {
    const space = content.lastIndexOf(' ', end)

    if (space >= anchor.end) end = space
  }

  return `${start > 0 ? '…' : ''}${stripMarkdown(content.slice(start, end))}${end < content.length ? '…' : ''}`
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

interface ParsedPractice extends Practice {
  bullet: boolean
}

interface Candidate extends ParsedPractice {
  position: number
  actionable: boolean
  tokens: Set<string>
  sequence: string[]
  sectionTokens: Set<string>
}

// Leading verbs that mark a practice as an instruction rather than background.
const imperatives = new Set([
  'add',
  'aim',
  'apply',
  'ask',
  'avoid',
  'build',
  'capture',
  'check',
  'choose',
  'commit',
  'confirm',
  'define',
  'do',
  'document',
  'evaluate',
  'explain',
  'expose',
  'follow',
  'grant',
  'include',
  'install',
  'keep',
  'link',
  'make',
  'match',
  'mount',
  'never',
  'obtain',
  'open',
  'pin',
  'place',
  'prefer',
  'preserve',
  'protect',
  'provide',
  'publish',
  'read',
  'record',
  'report',
  'resolve',
  'respect',
  'reuse',
  'review',
  'run',
  'select',
  'serve',
  'start',
  'state',
  'test',
  'treat',
  'update',
  'use',
  'validate',
  'verify',
  'write'
])

const minimumPractice = 20
const sentenceSplit = /(?<=[.!?])\s+(?=[\p{Lu}`"'(])/u

// Bullets, numbered items and paragraphs are the actionable parts of each standard. Continuation
// lines are joined, and long paragraphs are split into sentences so each practice stays specific.
const practicesFor = (entry: Standard): Candidate[] => {
  const found: ParsedPractice[] = []
  let section: string | null = null
  let current: string[] | null = null
  let paragraph: string[] = []
  let inFence = false

  const flush = (): void => {
    if (current) {
      const text = stripMarkdown(current.join(' '))

      if (text.length > 0) found.push({ section, text, bullet: true })
    }

    current = null

    const text = stripMarkdown(paragraph.join(' '))

    paragraph = []

    if (text.length === 0) return

    const parts =
      text.length <= practiceLength ? [text] : text.split(sentenceSplit)

    for (const part of parts) found.push({ section, text: part, bullet: false })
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

    if (line.trim() === '') {
      flush()
      continue
    }

    if (current && /^\s+/u.test(line)) {
      current.push(line.trim())
      continue
    }

    flush()

    // Tables and raw HTML are not prose practices.
    if (!/^\s*[|<]/u.test(line)) paragraph.push(line.trim())
  }

  flush()

  return found
    .filter(
      ({ text }) =>
        text.length >= minimumPractice && !/^\S+:\/\/\S+$/u.test(text)
    )
    .map((practice, position) => {
      const sequence = tokenize(practice.text)
      const first = /^\p{L}+/u.exec(practice.text)?.[0].toLowerCase() ?? ''

      return {
        ...practice,
        position,
        actionable: imperatives.has(first),
        tokens: new Set(sequence),
        sequence,
        sectionTokens: new Set(tokenize(practice.section ?? ''))
      }
    })
}

const practicesById = new Map(
  catalog.entries.map(entry => [entry.id, practicesFor(entry)])
)

// Words in the practice count fully; words only in its section heading count half.
const termScore = (
  candidate: Candidate,
  query: Query,
  factor: number
): number =>
  query.tokens.reduce((sum, token) => {
    const weight = (query.rarity.get(token) ?? 1) * factor

    if (inSet(candidate.tokens, token)) return sum + weight

    return inSet(candidate.sectionTokens, token) ? sum + weight / 2 : sum
  }, 0)

interface RankedPractice {
  candidate: Candidate
  task: number
  kind: number
  total: number
}

const comparePractices = (
  left: RankedPractice,
  right: RankedPractice
): number =>
  right.total - left.total || left.candidate.position - right.candidate.position

const fallbackOrder = (candidate: Candidate): number =>
  (candidate.bullet ? 2 : 0) + (candidate.actionable ? 1 : 0)

const selectPractices = (
  id: string,
  task: Query,
  kind: Query,
  seen: Set<string>
): Practice[] => {
  const candidates = (practicesById.get(id) ?? []).filter(
    candidate => !seen.has(candidate.text)
  )

  const ranked = candidates
    .map(candidate => {
      const fromTask =
        termScore(candidate, task, 2) +
        task.pairs.filter(pair => phraseCount(candidate.sequence, pair) > 0)
          .length *
          weights.phrase
      const fromKind = termScore(candidate, kind, 1)
      const bonus = fromTask + fromKind > 0 && candidate.actionable ? 0.5 : 0

      return {
        candidate,
        task: fromTask,
        kind: fromKind,
        total: fromTask + fromKind + bonus
      }
    })
    .filter(practice => practice.total > 0)
    .sort(comparePractices)

  const chosen: Candidate[] = []

  const take = (candidate: Candidate | undefined): void => {
    if (
      candidate &&
      !chosen.includes(candidate) &&
      chosen.length < practicesPerEntry
    )
      chosen.push(candidate)
  }

  // Lead with the best match for the task, then reserve a slot for the repository kind.
  take(ranked.find(practice => practice.task > 0)?.candidate)
  take(
    ranked.find(
      practice => practice.kind > 0 && !chosen.includes(practice.candidate)
    )?.candidate
  )

  for (const practice of ranked) take(practice.candidate)

  // Nothing matched: lead with actionable list items in document order.
  if (chosen.length === 0)
    for (const candidate of candidates.toSorted(
      (left, right) =>
        fallbackOrder(right) - fallbackOrder(left) ||
        left.position - right.position
    ))
      take(candidate)

  return chosen.map(candidate => {
    seen.add(candidate.text)

    return {
      section: candidate.section,
      text: truncate(candidate.text, practiceLength)
    }
  })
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
  const parsed = queryFor(query)
  const max = limit ?? searchLimit.default

  const scored = index
    .map(item => scoreEntry(item, parsed))
    .filter(result => result.score > 0)
    .sort(compareScored)

  return textResult({
    query,
    total: scored.length,
    results: scored.slice(0, max).map(({ item, score, matched }) => ({
      ...describe(item.entry),
      score: round(score),
      matched,
      excerpt: excerptFor(item, parsed, matched)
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
  const taskQuery = queryFor(task)
  const profile = kind ? kindProfiles[kind] : undefined
  const kindQuery = toQuery(
    (profile?.terms ?? []).filter(term => !taskQuery.tokens.includes(term))
  )
  const preferred = new Set(profile?.ids ?? [])

  const scored = index
    .map(item => {
      const fromTask = scoreEntry(item, taskQuery)
      const fromKind = scoreEntry(item, kindQuery, 0.5)
      const accepted = item.entry.status === 'accepted' ? 1 : 0.8
      const boost = fromTask.score > 0 && preferred.has(item.entry.id) ? 4 : 0

      // Kind words refine the ranking but can never outweigh the task itself.
      return {
        item,
        score:
          (fromTask.score + Math.min(fromKind.score, fromTask.score)) *
            accepted +
          boost,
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
  // Practices already shown for a higher-ranked standard are not repeated.
  const seen = new Set<string>()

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
      score: round(score),
      matched,
      practices: selectPractices(item.entry.id, taskQuery, kindQuery, seen)
    })),
    nextSteps: grounded.map(
      ({ item }) => `read_standard({"id":"${item.entry.id}"})`
    )
  })
}

export const createServer = (): McpServer => {
  const server = new McpServer(
    { name: 'santi020k-way', version: catalog.version },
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
