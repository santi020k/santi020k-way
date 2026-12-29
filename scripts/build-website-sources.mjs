import { writeFile } from 'node:fs/promises'

import { renderDashboard } from '../installer/dashboard.mjs'
import { readCatalog } from '../packages/way/dist/catalog.js'

import { buildWebsiteSources } from './lib/website-sources.mjs'

await buildWebsiteSources(new URL('../', import.meta.url), readCatalog().entries)

// Always fictional. Never inspect the machine that builds the public site.
const quality = { label: 'Quality', detail: 'Shared policy configured.', status: 'pass' }
const review = {
  label: 'Installed skills', detail: 'The review skill differs from the current package.',
  status: 'review', action: 'Preview changes with npx @santi020k/way upgrade --dry-run.'
}
const example = renderDashboard({
  sample: true,
  reviews: [{ label: 'Installed skills', count: 2 }],
  date: '2026-12-29', baseline: '2026-12-01', absent: 0,
  summary: { pass: 3, review: 2, skip: 0, new: 1, recurring: 1, resolved: 1 },
  projects: [
    { name: 'atlas-ui', kind: 'library', checks: [quality, { ...review, trend: 'recurring' }] },
    { name: 'field-notes', kind: 'website', checks: [{ ...quality, trend: 'resolved' }] },
    { name: 'weather-api', kind: 'service', checks: [quality, { ...review, trend: 'new' }] }
  ]
})

await writeFile(new URL('../apps/website/public/downloads/example.html', import.meta.url), example)
