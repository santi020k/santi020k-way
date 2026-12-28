import { eslint } from '@santi020k/pawl'
import * as espree from 'espree'

// Imported JavaScript must be parsed as JavaScript even when the importer is an Astro template.
export default [
  ...await eslint({ root: import.meta.dirname }),
  {
    settings: {
      'import-x/parsers-next': [{ extensions: ['.js', '.mjs', '.cjs'], parser: espree }]
    }
  }
]
