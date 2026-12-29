import { AxeBuilder } from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

import { inSequence } from './in-sequence.js'

test('choose a starter and filter a local report with the keyboard', async ({ page }) => {
  const errors: string[] = []

  page.on('pageerror', error => errors.push(error.message))
  page.on('response', response => {
    if (response.status() >= 400) errors.push(response.url())
  })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/start/')
  await page.getByRole('link', { name: /Choose a starter/ }).click()
  await expect(page).toHaveURL('/projects/')
  const choices = page.getByRole('group', { name: 'Project type' })

  await inSequence(['Library', 'Website', 'Service', 'Native app'], async name => {
    const button = choices.getByRole('button', { name })
    const active = page.locator('[data-project]:visible')

    await button.focus()
    await page.keyboard.press('Enter')
    await expect(button).toHaveAttribute('aria-pressed', 'true')
    await expect(active).toHaveCount(1)
    await expect(active).toContainText(`npx @santi020k/way init ${name.split(' ')[0]?.toLowerCase()}`)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  })
  await page.getByRole('link', { name: 'Explore a sample dashboard' }).click()
  await expect(page.getByRole('heading', { name: 'Repository health' })).toBeVisible()
  await expect(page.locator('details')).toHaveCount(3)
  const search = page.getByRole('searchbox')

  await search.fill('missing')
  await expect(page.getByRole('status')).toHaveText('No matching projects.')
  await search.fill('website')
  await expect(page.locator('details:visible')).toHaveCount(1)
  await search.fill('')
  await page.getByRole('checkbox').check()
  await expect(page.locator('details:visible')).toHaveCount(2)
  await page.locator('summary').first().focus()
  await page.keyboard.press('Enter')
  await expect(page.getByText('recurring', { exact: true })).toBeVisible()
  await expect(page.locator('details[open]').getByText(/Preview changes with npx/)).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()).violations).toEqual([])
  await page.reload()
  await expect(page.getByRole('searchbox')).toBeVisible()
  await page.goBack()
  await expect(page).toHaveURL('/projects/')
  expect(errors).toEqual([])
})

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false })

  test('all project walkthroughs and findings remain available', async ({ page }) => {
    await page.goto('/projects/')
    await expect(page.locator('[data-project]:visible')).toHaveCount(4)
    await page.getByRole('link', { name: 'Explore a sample dashboard' }).click()
    await expect(page.getByRole('searchbox')).toHaveCount(0)
    await page.locator('summary').last().click()
    await expect(page.getByText('new', { exact: true })).toBeVisible()
  })
})
