import type { APIContext } from 'astro'

import { absoluteUrl, discoveryPaths, escapeXml, requireSite, xmlResponse } from '../lib/discovery'

export const GET = ({ site }: APIContext): Response => {
  const origin = requireSite(site)
  const urls = discoveryPaths.map(path => `  <url><loc>${escapeXml(absoluteUrl(path, origin))}</loc></url>`)

  return xmlResponse(`<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>`)
}
