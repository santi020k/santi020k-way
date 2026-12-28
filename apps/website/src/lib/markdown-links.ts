import { posix, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

import { readCatalog } from '@santi020k/way/catalog'

// Rewrite real Markdown links before rendering, leaving fenced examples untouched.
export const handbookMarkdown = () => {
  const root = fileURLToPath(new URL('../../../../', import.meta.url))
  const routes = new Map(readCatalog().entries.map(entry => [entry.source, `/standards/${entry.id}/`]))

  return (tree: { children: { type: string, depth?: number }[] }, file: { path: string }): void => {
    const documentPath = relative(root, file.path).split(sep).join('/')

    // The page shell supplies the document title.
    const first = tree.children[0]

    if (first?.type === 'heading' && first.depth === 1) tree.children.shift()

    const visit = (node: unknown): void => {
      if (typeof node !== 'object' || node === null) return

      if (
        'type' in node &&
        node.type === 'link' &&
        'url' in node &&
        typeof node.url === 'string'
      ) {
        let url = node.url
        const source = posix.normalize(posix.join(posix.dirname(documentPath), url))
        const route = routes.get(source)

        if (route) url = route

        if (url.startsWith('../templates/'))
          url = url.replace('../templates/', '/downloads/')

        node.url = url
      }

      if ('children' in node && Array.isArray(node.children))
        node.children.forEach((child: unknown) => {
          visit(child)
        })
    }

    visit(tree)
  }
}
