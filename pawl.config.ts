import { definePolicy } from '@santi020k/pawl'

// ESLint stays the linter behind `eslint . --max-warnings=0`. Prettier keeps documents, JSON, YAML
// and CSS; the style matches Prettier's current output so those checks keep their result.
export default definePolicy({
  extends: '@santi020k/pawl-policy',
  engine: 'eslint',
  formatter: 'prettier',
  style: {
    indent: 2,
    lineWidth: 80,
    quotes: 'single',
    semicolons: false,
    trailingCommas: 'none',
    arrowParens: 'as-needed'
  },
  testRunners: {
    playwright: ['tests/**'],
    node: ['packages/way/test/**', 'scripts/lib/**/*.test.mjs']
  }
})
