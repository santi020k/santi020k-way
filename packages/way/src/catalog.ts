import data from './generated/catalog.js'
import { parseCatalog } from './catalog-schema.js'

export type { Catalog, Standard } from './catalog-schema.js'
export { standardSchema } from './catalog-schema.js'

export const readCatalog = () => parseCatalog(data)
