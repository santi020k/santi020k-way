import type { APIContext } from 'astro'

import { absoluteUrl, escapeXml, requireSite, xmlResponse } from '../lib/discovery'

export const GET = ({ site }: APIContext): Response => {
  const sitemap = escapeXml(absoluteUrl('/sitemap.xml', requireSite(site)))

  return xmlResponse(`<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <sitemap><loc>${sitemap}</loc></sitemap>\n</sitemapindex>`)
}
