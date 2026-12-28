import { readCatalog } from '@santi020k/way/catalog'

import changelog from '../../../../packages/way/CHANGELOG.md?raw'

import { navigation } from './navigation'

const files = import.meta.glob<string>('../../../../skills/*/SKILL.md', { eager: true, query: '?raw', import: 'default' })

export const skills = Object.values(files).map(source => {
  const title = /^name: (.+)$/mu.exec(source)?.[1]
  const description = /^description: (.+)$/mu.exec(source)?.[1]

  if (!title || !description) throw new Error('Missing skill metadata')

  return { title, description, href: `/skills/#${title}`, meta: 'Skill', source }
}).sort((left, right) => left.title.localeCompare(right.title))

export const tools = ([
  ['Interface', 'Lumen', 'Build accessible controls for the web and native apps.'],
  ['Interface', 'Theme', 'Share color, typography and brand assets.'],
  ['Checks', 'ESLint Config Basic', 'Choose lint rules for each framework.'],
  ['Checks', 'Astro Doctor', 'Diagnose problems specific to Astro.'],
  ['Checks', 'Quality', 'Run the same checks in Git hooks and CI.'],
  ['Delivery', 'Commitprompt', 'Write and validate commit messages.'],
  ['Delivery', 'Dep Beacon', 'Review dependencies and vulnerability reports.'],
  ['Delivery', 'OG', 'Generate social preview images.'],
  ['Interface', 'Auth', 'Add authentication to supported applications.']
] as const).map(([group, title, description]) => ({
  group,
  title,
  description,
  meta: 'Tool',
  href: `/standards/packages/#${title.toLowerCase().replaceAll(' ', '-')}`
}))

const pageKeywords = new Map([
  ['/start/', 'Install setup migration upgrade pnpm run link Codex Claude Code Zed Antigravity plugins'],
  ['/workflow/', 'Git task start finish audit status worktree release branch'],
  ['/architecture/', 'Catalog Markdown plugin ownership decisions build'],
  ['/changelog/', changelog]
])

export const searchIndex = [
  ...navigation.map(({ label, ...item }) => ({ ...item, title: label, meta: 'Page', keywords: pageKeywords.get(item.href) ?? '' })),
  ...skills.map(({ source, ...skill }) => ({ ...skill, keywords: source })),
  ...tools.map(tool => ({ ...tool, keywords: '' })),
  ...readCatalog().entries.map(entry => ({
    title: entry.title,
    description: entry.summary,
    meta: 'Standard',
    href: `/standards/${entry.id}/`,
    keywords: [...entry.tags, entry.content].join(' ')
  }))
]
