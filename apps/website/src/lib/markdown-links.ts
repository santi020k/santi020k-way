import { posix, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

import { scrollableTables } from '@santi020k/site/astro'
import { readCatalog } from '@santi020k/way/catalog'

// Rewrite real Markdown links before rendering, leaving fenced examples untouched.
export const handbookMarkdown = () => {
  const root = fileURLToPath(new URL('../../../../', import.meta.url))
  const references = new Map(readCatalog().entries.map(entry => [`references/${entry.id}.md`, `/standards/${entry.id}/`]))
  const routes = new Map(readCatalog().entries.map(entry => [entry.source, `/standards/${entry.id}/`]))

  return (tree: { children: { type: string, depth?: number }[] }, file: { path: string }): void => {
    const documentPath = relative(root, file.path).split(sep).join('/')

    const isSkill = documentPath.startsWith('skills/')

    // The page shell supplies the document title.
    const first = tree.children[0]

    if (first?.type === 'heading' && first.depth === 1) tree.children.shift()

    const visit = (node: unknown): void => {
      if (typeof node !== 'object' || node === null) return

      // Skill tables can overflow the reading column on small screens.
      if (isSkill && 'type' in node && node.type === 'table')
        Object.assign(node, { data: { hProperties: { tabIndex: 0 } } })

      if (
        'type' in node &&
        node.type === 'link' &&
        'url' in node &&
        typeof node.url === 'string'
      ) {
        let url = node.url
        const source = posix.normalize(posix.join(posix.dirname(documentPath), url))
        const route = isSkill ? references.get(url) : routes.get(source)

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

interface HtmlNode {
  children?: HtmlNode[]
  tagName?: string
}

// Adapt Site's heading and table visitor to the handbook's unified processor.
const wrapTables = (tree: HtmlNode): void => {
  const { element } = scrollableTables()
  const visit = (parent: HtmlNode): void => {
    parent.children?.forEach((node, index, children) => {
      if (node.tagName && element.filter.includes(node.tagName)) {
        element.visit(node, {
          wrapNode(table: HtmlNode, wrapper: HtmlNode) {
            wrapper.children = [table]
            children[index] = wrapper
          }
        })
      }
      visit(node)
    })
  }

  visit(tree)
}

export const handbookTables = () => wrapTables
