import { defineConfig } from '@playwright/test'

const port = Number(process.env.WAY_TEST_PORT ?? '4329')

if (!Number.isInteger(port) || port < 1024 || port > 65535)
  throw new Error('WAY_TEST_PORT must be an integer between 1024 and 65535.')

const workersValue = process.env.WAY_TEST_WORKERS
const workers = workersValue === undefined ? undefined : Number(workersValue)

if (workers !== undefined && (!Number.isInteger(workers) || workers < 1))
  throw new Error('WAY_TEST_WORKERS must be a positive integer.')

const baseURL = `http://127.0.0.1:${port}`
const preview = 'pnpm --filter @santi020k/way-website exec astro preview'
const command = `${preview} --host 127.0.0.1 --port ${port} --ignore-lock`

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  ...(workers === undefined ? {} : { workers }),
  use: { baseURL, trace: 'retain-on-failure' },
  webServer: { command, url: baseURL, reuseExistingServer: false },
  projects: (['desktop', 'mobile'] as const).flatMap(size => (['dark', 'light'] as const).map(theme => ({
    name: `${size}-${theme}`,
    use: {
      viewport: size === 'desktop' ? { width: 1440, height: 1000 } : { width: 390, height: 844 },
      colorScheme: theme
    }
  })))
})
