export const navigation = [
  { href: '/', label: 'Overview', description: 'The engineering handbook.' },
  { href: '/start/', label: 'Get started', description: 'Connect your tools and install the plugins.' },
  { href: '/standards/', label: 'Standards', description: 'Design, code and working agreements.' },
  { href: '/skills/', label: 'Skills', description: 'Workflows for coding assistants.' },
  { href: '/workflow/', label: 'Git workflow', description: 'Follow a task from branch to release.' },
  { href: '/ecosystem/', label: 'Ecosystem', description: 'Libraries and tools by purpose.' },
  { href: '/architecture/', label: 'Architecture', description: 'How the catalog, plugins and website fit together.' },
  { href: '/projects/', label: 'Project guide', description: 'Choose a starter and track repository health.' },
  { href: '/changelog/', label: 'Changelog', description: 'Release notes and migration steps.' }
]

export const isCurrentRoute = (path: string, href: string): boolean => href === '/' ? path === href : path.startsWith(href)
