import { readCatalog } from '@santi020k/way/catalog'
import { defineCollection } from 'astro:content'
import { glob } from 'astro/loaders'

export const collections = {
  guides: defineCollection({
    loader: glob({
      base: '../../',
      pattern: readCatalog().entries.map(entry => entry.source),
      generateId: ({ entry }) => entry
    })
  })
}
