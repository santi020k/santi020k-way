import { unified } from '@astrojs/markdown-remark'
import { santiSite } from '@santi020k/site/astro'
import { defineConfig } from 'astro/config'

import { handbookMarkdown, handbookTables } from './src/lib/markdown-links.ts'

export default defineConfig({
  site: 'https://way.santi020k.com',
  trailingSlash: 'always',
  output: 'static',
  integrations: [santiSite()],
  markdown: { processor: unified({ remarkPlugins: [handbookMarkdown], rehypePlugins: [handbookTables] }) },
  vite: {
    build: {
      // Share one cacheable stylesheet across the static handbook routes.
      cssCodeSplit: false
    }
  }
})
