import { AxeBuilder } from '@axe-core/playwright'
import { expect, type Locator, test } from '@playwright/test'

import { inSequence } from './in-sequence.js'

const hrefs = async (links: Locator): Promise<(string | null)[]> =>
  await links.evaluateAll(elements => elements.map(element => element.getAttribute('href')))

test('tool names and aliases surface the usage guide in website search', async ({ page }) => {
  await page.goto('/standards/')

  const search = page.getByRole('searchbox')
  const guide = page.locator('[data-search][href="/standards/packages/"]')

  await inSequence([
    'Lumen',
    'Theme',
    'ESLint Config Basic',
    'Quality',
    'Astro Doctor',
    'astro-doctor',
    'Commitprompt',
    'Dep Beacon',
    'dep-beacon',
    'OG',
    'Open Graph',
    'santi-og',
    'Auth'
  ], async query => {
    await search.fill(query)

    await expect(guide, query).toBeVisible()
  })

  await guide.focus()

  await page.keyboard.press('Enter')

  await expect(page).toHaveURL(/\/standards\/packages\/$/u)

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Preferred tools and package boundaries')
})

test('homepage chapters and tools link to their guides', async ({ page }) => {
  await page.goto('/')

  const chapters = page.locator('.chapters a')

  await expect(chapters).toHaveCount(6)

  await expect(page.locator('.chapter-grid a > div').filter({ has: page.locator('svg') })).toHaveCount(6)

  expect(await hrefs(chapters)).toEqual([
    '/standards/',
    '/skills/',
    '/workflow/',
    '/ecosystem/',
    '/architecture/',
    '/changelog/'
  ])

  const tools = page.locator('.tool-list a')

  await expect(tools).toHaveCount(9)

  await expect(tools.locator('svg')).toHaveCount(18)

  await expect(tools).toContainText(['Lumen', 'Theme', 'Site', 'OG', 'Pawl', 'Tilde', 'Astro Doctor', 'Quality', 'Commitprompt'])

  expect(await hrefs(tools)).toEqual([
    '/standards/packages/#lumen',
    '/standards/packages/#theme',
    '/standards/packages/#edge-and-site',
    '/standards/packages/#og',
    '/standards/packages/#pawl-and-tilde',
    '/standards/packages/#pawl-and-tilde',
    '/standards/packages/#astro-doctor',
    '/standards/packages/#quality',
    '/standards/packages/#commitprompt'
  ])

  await tools.filter({ hasText: 'Pawl' }).focus()

  await page.keyboard.press('Enter')

  await expect(page).toHaveURL(/\/standards\/packages\/#pawl-and-tilde$/u)

  const heading = page.getByRole('heading', { name: 'Pawl and Tilde', exact: true })

  await expect(heading).toHaveAttribute('id', 'pawl-and-tilde')

  await expect(heading).toBeInViewport()
})

test('tool guides have usable section links and accessible responsive content', async ({ page }, testInfo) => {
  await page.goto('/standards/packages/')

  await inSequence([
    ['Lumen', 'lumen'],
    ['Theme', 'theme'],
    ['ESLint Config Basic', 'eslint-config-basic'],
    ['Quality', 'quality'],
    ['Astro Doctor', 'astro-doctor'],
    ['Commitprompt', 'commitprompt'],
    ['Dep Beacon', 'dep-beacon'],
    ['OG', 'og'],
    ['Auth', 'auth']
  ] as const, async ([name, id]) => {
    const link = page.getByRole('link', { name, exact: true })

    await expect(link).toHaveAttribute('href', `#${id}`)

    await link.focus()

    await page.keyboard.press('Enter')

    await expect(page).toHaveURL(new RegExp(`#${id}$`, 'u'))

    await expect(page.getByRole('heading', { name, exact: true })).toHaveAttribute('id', id)

    await expect(page.getByRole('heading', { name, exact: true })).toBeInViewport()
  })

  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)

  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()).violations).toEqual([])

  await page.goto('/standards/packages/')

  await page.screenshot({ path: testInfo.outputPath('tool-guide.png') })

  await page.goto('/standards/packages/#og')

  await page.screenshot({ path: testInfo.outputPath('og-guide.png') })
})
