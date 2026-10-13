import assert from 'node:assert/strict'

import { AxeBuilder } from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

const pages = [
  { path: '/support/', title: 'Support', phrase: 'then open a GitHub issue with the Way version' },
  { path: '/privacy/', title: 'Privacy', phrase: 'Read Cloudflare\'s privacy policy for its practices' },
  { path: '/terms/', title: 'Terms of use', phrase: 'provided under the MIT license' }
]

for (const information of pages) {
  test(`${information.title} supports accessible reading and navigation`, async ({ page, request }, testInfo) => {
    await page.goto('/')

    await page.getByRole('contentinfo').getByRole('link', { name: information.title, exact: true }).click()

    await expect(page).toHaveURL(information.path)

    await expect(page.getByRole('heading', { level: 1 })).toHaveText(information.title)

    await expect(page.getByRole('article')).toContainText(information.phrase)

    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', `https://way.santi020k.com${information.path}`)

    const navigation = page.getByRole('navigation', { name: 'Support and policies' })
    const current = navigation.getByRole('link', { name: information.title, exact: true })

    await expect(current).toHaveAttribute('aria-current', 'page')

    await current.focus()

    await expect(current).toBeFocused()

    for (const link of await navigation.getByRole('link').all()) {
      const box = await link.boundingBox()

      assert.ok(box)

      expect(box.height).toBeGreaterThanOrEqual(44)
    }

    const hrefs = await page.getByRole('main').locator('a[href^="/"]').evaluateAll(links => links.map(link => link.getAttribute('href')).filter((href): href is string => href !== null))

    for (const href of new Set(hrefs)) expect((await request.get(href)).status(), href).toBe(200)

    expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()).violations).toEqual([])

    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)

    await page.screenshot({ path: testInfo.outputPath(`${information.title.toLowerCase().replaceAll(' ', '-')}.png`), fullPage: true })

    await page.setViewportSize({ width: 320, height: 640 })

    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%'
    })

    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  })
}
