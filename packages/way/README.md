# @santi020k/way

The catalog behind [way.santi020k.com](https://way.santi020k.com) and the Way plugins: every standard
with its scope, review date and content hash. It is an internal workspace package and is not published.

```js
import { readCatalog } from '@santi020k/way/catalog'

const { version, entries } = readCatalog()
```

`scripts/build-catalog.mjs` generates it from [`standards/catalog.json`](../../standards/catalog.json).
Builds and catalog reads validate source metadata, unique IDs, the required core entry, and SHA-256
content and catalog integrity.

## License

MIT. See [LICENSE](LICENSE).
