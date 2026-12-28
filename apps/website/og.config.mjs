import { readdirSync, readFileSync } from 'node:fs'

import { definePresetConfig } from '@santi020k/og/presets'
import { readCatalog } from '@santi020k/way/catalog'

import { parseSkill } from './src/lib/skill.ts'

const directory = new URL('../../skills/', import.meta.url)
const skills = readdirSync(directory, { withFileTypes: true }).filter(entry => entry.isDirectory()).map(({ name }) => {
  const skill = parseSkill(readFileSync(new URL(`${name}/SKILL.md`, directory), 'utf8'))
  const title = skill.title.replaceAll('-', ' ').replace(/^./u, letter => letter.toUpperCase()).replace(/^Ios /u, 'iOS ').replace(/ d1$/u, ' D1')

  return { ...skill, title }
})
const standards = readCatalog().entries.map(({ id, title, summary }) => ({
  href: `/standards/${id}/`, title, description: summary, meta: 'Standard'
}))

export default definePresetConfig({
  cache: { manifest: '.og-cache.json' },
  outputDirectory: 'public/og',
  routeManifest: { file: '.og-routes.json', publicPath: '/og' },
  clean: true,
  icons: {
    source: 'public/favicon.svg',
    outputDirectory: 'public/icons',
    background: '#fafafa',
    manifest: {
      name: 'The santi020k Way', shortName: 'Way', lang: 'en', display: 'browser',
      startUrl: '/', scope: '/', themeColor: '#6b469e'
    }
  },
  cards: [{
    output: 'handbook.png',
    route: { pathname: '/' },
    data: {
      title: 'How we build.',
      description: 'Engineering standards, agent skills and Git workflows.',
      badge: 'Engineering handbook'
    }
  }, ...[...standards, ...skills].map(({ href, title, description, meta }) => ({
    output: `${href.slice(1, -1)}.png`,
    route: { pathname: href, alt: `${meta} — ${title}` },
    data: { title, description, badge: meta, variant: 'docs' }
  }))],
  preset: {
    variant: 'product',
    pattern: 'dots',
    brand: { name: 'The santi020k Way', domain: 'way.santi020k.com', logo: 'public/favicon.svg' },
    theme: {
      accent: '#6b469e',
      background: '#fafafa',
      foreground: '#242424',
      muted: '#505050',
      panel: '#efebf6'
    }
  }
})
