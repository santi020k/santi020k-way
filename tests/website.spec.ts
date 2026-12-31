import assert from 'node:assert/strict'

import { AxeBuilder } from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'
import { runRouteContract } from '@santi020k/site/verify'

import { readCatalog } from '../packages/way/dist/catalog.js'

import { inSequence } from './in-sequence.js'

const expectAccessibleRoute = async (page: Page, route: string): Promise<void> => {
  const colorScheme = await page.evaluate(() => matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
  const [response, report] = await Promise.all([
    page.waitForResponse(result => result.request().isNavigationRequest()),
    runRouteContract({
      page, route, colorScheme,
      analyzeAccessibility: async () => (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()).violations
    })
  ])

  expect(report.h1Count).toBe(1)
  expect(report.hasHorizontalOverflow).toBe(false)
  expect(report.consoleErrors).toEqual([])
  expect(report.violations).toEqual([])
  expect(response.status()).toBe(200)

  await expect(page.locator('footer .footer-version')).toContainText(`v${readCatalog().version}`)

  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', `https://way.santi020k.com${route}`)

  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
}

test('wide handbook tables scroll with the keyboard', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/standards/packages/')

  const region = page.locator('.table-scroll').first()

  await expect(region).toHaveRole('region')
  await expect(region).toHaveAccessibleName(/.+/u)
  await expect(region.getByRole('table')).toBeVisible()
  await region.focus()
  await page.keyboard.press('ArrowRight')
  await expect.poll(() => region.evaluate(element => element.scrollLeft)).toBeGreaterThan(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

test('/ is accessible and fits the viewport', async ({ page }, testInfo) => {
  await expectAccessibleRoute(page, '/')
  await expect(page.locator('.landscape canvas')).toBeAttached()
  await expect.poll(() => page.locator('.terrain use').evaluate(node => node instanceof SVGUseElement && node.getBBox().width)).toBe(800)

  await page.screenshot({ path: testInfo.outputPath('home.png'), fullPage: true })
})

test('home keeps the terrain clear of the copy as the layout reflows', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => document.fonts.ready)

  await inSequence(['100%', '200%'], async fontSize => {
    await page.evaluate(size => {
      document.documentElement.style.fontSize = size
    }, fontSize)

    await inSequence([320, 390, 768, 900, 1025, 1440], async width => {
      await page.setViewportSize({ width, height: 900 })

      const copy = await page.locator('.hero-copy').boundingBox()
      const terrain = await page.locator('.landscape').boundingBox()

      assert.ok(copy && terrain)

      const size = `${width}px at ${fontSize}`

      expect(copy.x + copy.width <= terrain.x || copy.y + copy.height <= terrain.y, size).toBe(true)
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), size).toBe(true)
    })
  })
})

for (const route of ['/standards/', '/start/', '/projects/', '/architecture/', '/standards/design/', '/skills/', '/skills/merge-into-release/', '/ecosystem/', '/workflow/', '/changelog/']) {
  test(`${route} is accessible and fits the viewport`, async ({ page }) => {
    await expectAccessibleRoute(page, route)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  })
}

test('search has results, an empty state, and reset', async ({ page }) => {
  await page.goto('/standards/')

  const search = page.getByRole('searchbox')

  await search.fill('Design and brand')

  await expect(page.locator('[data-search]:visible')).toHaveCount(1)

  await search.fill('does-not-exist-8491')

  await expect(page.locator('[data-search]:visible')).toHaveCount(0)

  await search.fill('')

  await expect(page.locator('[data-search]:visible')).toHaveCount(readCatalog().entries.length)
})

test('theme and keyboard code tabs remain usable', async ({ page }) => {
  await page.goto('/start/')

  const before = await page.locator('html').getAttribute('data-theme')

  await page.getByRole('button', { name: 'Toggle color theme' }).click()

  await expect(page.locator('html')).toHaveAttribute('data-theme', before === 'dark' ? 'light' : 'dark')

  await page.reload()

  await expect(page.locator('html')).toHaveAttribute('data-theme', before === 'dark' ? 'light' : 'dark')

  const tabs = page.getByRole('tablist', { name: 'Plugin installation commands' })

  await tabs.getByRole('tab', { name: 'Codex', exact: true }).focus()

  await page.keyboard.press('ArrowRight')

  await expect(tabs.getByRole('tab', { name: 'Claude Code', exact: true })).toBeFocused()

  await page.keyboard.press('Enter')

  await expect(tabs.getByRole('tab', { name: 'Claude Code', exact: true })).toHaveAttribute('aria-selected', 'true')
})

test('all catalog entries and their local links resolve', async ({ page, request }) => {
  await page.goto('/standards/')

  const paths = await page.locator('[data-search]').evaluateAll(entries => entries.map(entry => entry.getAttribute('href')).filter((href): href is string => href !== null))

  await inSequence(paths, async path => {
    const response = await page.goto(path)

    assert.ok(response)

    expect(response.status()).toBe(200)

    const local = await page.locator('main a[href]').evaluateAll(links => links.map(link => link.getAttribute('href')).filter((href): href is string => href?.startsWith('/') === true))

    await inSequence(local, async href => {
      expect((await request.get(href)).status(), href).toBe(200)
    })
  })
})

test('project installation, templates and individual skills', async ({ page, request }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/start/')
  await expect(page.locator('main')).toContainText('npx @santi020k/way')
  await page.getByText('Install from GitHub if npm is unavailable').click()
  await expect(page.locator('details').first()).toContainText('releases/download/v')

  await inSequence(['AGENTS.md', 'CLAUDE.md'], async name => {
    const path = `/downloads/${name}`

    await expect(page.getByRole('link', { name, exact: true })).toHaveAttribute('href', path)

    const response = await request.get(path)

    expect(await response.text()).toContain('way-review')
  })

  await page.getByRole('link', { name: 'Browse skills' }).click()
  await page.locator('#way-review summary').click()
  await expect(page.locator('#way-review')).toContainText('npx @santi020k/way both way-review')
  await page.goBack()
  await expect(page).toHaveURL('/start/')
})
