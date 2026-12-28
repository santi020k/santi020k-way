import type { LlmsTxtSection } from '@santi020k/site/astro'

import { searchIndex } from './handbook'

export const discoverySections: LlmsTxtSection[] = ['Page', 'Skill', 'Standard'].map(meta => ({
  title: `${meta}s`,
  links: searchIndex.filter(item => item.meta === meta)
}))

export const discoveryPaths: string[] = [...new Set(discoverySections.flatMap(section => section.links.map(link => link.href)))]

export const requireSite = (site: URL | undefined): URL => {
  if (!site) throw new Error('Astro `site` must be configured for discovery routes')

  return site
}

export const absoluteUrl = (path: string, site: URL): string => new URL(path, site).href

const xmlEntities = new Map([['&', '&amp;'], ['<', '&lt;'], ['>', '&gt;'], ['"', '&quot;'], ['\'', '&apos;']])

export const escapeXml = (value: string): string => value.replaceAll(/[&<>"']/gu, character => xmlEntities.get(character) ?? character)

export const xmlResponse = (body: string): Response => new Response(`<?xml version="1.0" encoding="UTF-8"?>\n${body}\n`, {
  headers: { 'Content-Type': 'application/xml; charset=utf-8' }
})

export const textResponse = (body: string): Response => new Response(body, {
  headers: { 'Content-Type': 'text/plain; charset=utf-8' }
})
