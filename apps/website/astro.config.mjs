import { defineConfig } from 'astro/config'

export default defineConfig({
  site: 'https://way.santi020k.com',
  trailingSlash: 'always',
  output: 'static',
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
