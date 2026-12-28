import { renderLlmsTxt } from '@santi020k/site/astro'
import type { APIContext } from 'astro'

import { discoverySections, requireSite, textResponse } from '../lib/discovery'

export const GET = ({ site }: APIContext): Response => textResponse(renderLlmsTxt({
  name: 'Way',
  summary: 'The santi020k engineering handbook: shared standards, assistant skills and the Git workflow for every project.',
  siteUrl: requireSite(site).href,
  sections: discoverySections
}))
