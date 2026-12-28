import { definePresetConfig } from '@santi020k/og/presets'

export default definePresetConfig({
  cache: { manifest: '.og-cache.json' },
  outputDirectory: 'public/og',
  cards: [{
    output: 'handbook.png',
    data: {
      title: 'How we build.',
      description: 'Engineering standards, agent skills and Git workflows.',
      badge: 'Engineering handbook'
    }
  }],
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
