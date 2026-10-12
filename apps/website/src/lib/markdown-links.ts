import { posix } from 'node:path'

import { readCatalog } from '@santi020k/way/catalog'

const resolveLink = (url: string, source: string, routes: Map<string, string>): string => {
  if (!url || /^(?:[a-z][a-z0-9+.-]*:|[/?#])/iu.test(url)) return url

  const separator = url.search(/[?#]/u)
  const pathname = separator === -1 ? url : url.slice(0, separator)
  const suffix = separator === -1 ? '' : url.slice(separator)
  const target = posix.normalize(posix.join(posix.dirname(source), pathname))
  const route = routes.get(target)

  if (route) return `${route}${suffix}`

  if (target.startsWith('templates/'))
    return `/downloads/${target.slice('templates/'.length)}${suffix}`

  return url
}

// Rewrite real Markdown links before rendering, leaving fenced examples untouched.
export const localTemplateLinks =
  (options: { source: string }) => (tree: unknown): void => {
    const routes = new Map(readCatalog().entries.map(entry => [entry.source, `/standards/${entry.id}/`]))

    const visit = (node: unknown): void => {
      if (typeof node !== 'object' || node === null) return

      if (
        'type' in node &&
        (node.type === 'link' || node.type === 'definition') &&
        'url' in node &&
        typeof node.url === 'string'
      ) {
        node.url = resolveLink(node.url, options.source, routes)
      }

      if ('children' in node && Array.isArray(node.children))
        node.children.forEach((child: unknown) => {
          visit(child)
        })
    }

    visit(tree)
  }
