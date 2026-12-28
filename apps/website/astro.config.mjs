import { unified } from '@astrojs/markdown-remark'
import { defineConfig } from 'astro/config'

import { handbookMarkdown } from './src/lib/markdown-links.ts'

export default defineConfig({
  site: 'https://way.santi020k.com',
  trailingSlash: 'always',
  output: 'static',
  markdown: { processor: unified({ remarkPlugins: [handbookMarkdown] }) },
  vite: {
    build: {
      // Share one cacheable stylesheet across the static handbook routes.
      cssCodeSplit: false,
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              { name: 'phone-metadata', test: /libphonenumber.*metadata/u }
            ]
          }
        }
      }
    }
  }
})
