import { expect, test } from '@playwright/test'

import { readCatalog } from '../packages/way/dist/catalog.js'

import { inSequence } from './in-sequence.js'

test('search finds skills, standards and routes with keyboard and pointer', async ({ page }) => {
  await page.goto('/')

  const search = page.getByRole('button', { name: 'Search handbook' })

  await search.click()

  const dialog = page.getByRole('dialog', { name: 'Search the handbook' })
  const input = dialog.getByRole('combobox')

  await expect(input).toBeFocused()

  await input.fill('unfindable-034812')

  await expect(dialog.getByText('No results found.')).toBeVisible()

  await expect(dialog.getByRole('option')).toHaveCount(0)

  await input.fill('merge-into-release')

  await expect(dialog.getByRole('option').first()).toContainText('merge-into-release')

  await page.keyboard.press('ArrowDown')

  await expect(dialog.getByRole('option').nth(1)).toHaveAttribute('aria-selected', 'true')

  await page.keyboard.press('ArrowUp')

  await expect(dialog.getByRole('option').first()).toHaveAttribute('aria-selected', 'true')

  await page.keyboard.press('Enter')

  await expect(page).toHaveURL('/skills/merge-into-release/')

  await expect(page.getByRole('heading', { level: 1, name: 'merge-into-release' })).toBeInViewport()

  await page.goBack()

  await expect(page).toHaveURL('/')

  // The static fallback is a link until Lumen binds the keyboard shortcut.
  await expect(search).toBeVisible()

  await page.keyboard.press('Control+k')

  await expect(input).toBeFocused()

  await input.fill('Quality without a mute button')

  await expect(dialog.getByRole('option').first()).toContainText('Quality without a mute button')

  await input.fill('Changelog')

  await expect(dialog.getByRole('option').first()).toContainText('Changelog')

  await dialog.getByRole('option').first().click()

  await expect(page).toHaveURL('/changelog/')

  await expect(page.getByRole('heading', { name: readCatalog().version, exact: true })).toBeVisible()
})

test('skills filter, workflow and ecosystem links work with reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })

  await page.goto('/skills/')

  const query = page.getByRole('searchbox')

  await query.fill('missing-7821')

  await expect(page.getByText('No matching skills.', { exact: false })).toBeVisible()

  await query.fill('ios-simulator-check')

  await expect(page.locator('[data-skill]:visible')).toHaveCount(1)

  await page.locator('#ios-simulator-check summary').click()

  await expect(page.locator('#ios-simulator-check details p')).toBeVisible()

  await page.goto('/workflow/')

  await inSequence(['git task start', 'git task status', 'git task finish', 'git task audit'], async command => {
    await expect(page.locator('[data-panel]:visible')).toContainText(command)

    await page.locator('#advance').click()
  })

  await expect(page.locator('[data-panel]:visible')).toContainText('git task start')

  await page.goto('/ecosystem/')

  await page.locator('.catalog-entry').filter({ hasText: 'Lumen' }).click()

  await expect(page).toHaveURL('/standards/packages/#lumen')

  await page.reload()

  await expect(page.locator('#lumen')).toBeInViewport()
})

test.describe('static fallback', () => {
  test.use({ javaScriptEnabled: false })

  test('search leads to the catalog and the workflow stays readable', async ({ page }) => {
    await page.goto('/')

    await page.getByRole('link', { name: 'Search handbook' }).click()

    await expect(page).toHaveURL('/standards/#standards-search')

    await page.goto('/workflow/')

    await expect(page.locator('[data-panel]:visible')).toHaveCount(4)
  })
})
