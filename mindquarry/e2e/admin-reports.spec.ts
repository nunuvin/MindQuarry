import { expect, test, type Page } from '@playwright/test'

import { authStatePaths } from './auth.shared'
import { createThrowawayUser, installCookieNoticeBypass } from './test-helpers'

test.use({ storageState: authStatePaths.admin })
test.describe.configure({ mode: 'serial' })

async function escalateThrowawayUserReport(page: Page, username: string) {
  await installCookieNoticeBypass(page)

  await page.goto('/q/playwright/settings?tab=bans')
  const scopedActionForm = page.locator('form').filter({ has: page.getByRole('button', { name: 'Apply Action' }) }).first()

  await scopedActionForm.getByPlaceholder('Exact username').fill(username)
  await scopedActionForm.locator('select[name="action_type"]').selectOption({ label: 'Silence in this quarry' })
  await scopedActionForm.getByPlaceholder('Reason').fill(`Escalate ${username} to admin reports from Playwright coverage.`)
  await Promise.all([
    page.waitForURL((url) => url.pathname === '/q/playwright/settings' && url.searchParams.get('status') === 'restriction-saved', { timeout: 20000 }),
    scopedActionForm.getByRole('button', { name: 'Apply Action' }).click(),
  ])

  await page.goto('/q/playwright/mod/history')
  const restrictionCard = page.locator('article').filter({ hasText: username }).first()
  await expect(restrictionCard).toBeVisible({ timeout: 15000 })

  await Promise.all([
    page.waitForURL((url) => url.pathname === '/q/playwright/mod/history' && url.searchParams.get('status') === 'sent-to-instance', { timeout: 30000 }),
    restrictionCard.getByRole('button', { name: 'Escalate to instance admins' }).click(),
  ])

  await expect(page.getByText('The user was escalated to instance admins.')).toBeVisible({ timeout: 15000 })
}

test('instance admins can dismiss escalated user reports', async ({ browser, page }) => {
  test.setTimeout(90000)
  const tempUser = await createThrowawayUser(browser, 'pwreportdismiss')

  await escalateThrowawayUserReport(page, tempUser.username)

  await page.goto('/admin/reports')
  const reportCard = page.locator('article').filter({ hasText: tempUser.username }).first()
  await expect(reportCard).toBeVisible({ timeout: 30000 })

  await reportCard.getByRole('button', { name: 'Dismiss' }).click()
  await expect(page.locator('article').filter({ hasText: tempUser.username })).toHaveCount(0, { timeout: 15000 })
})

test('instance admins can action escalated reports into moderation history', async ({ browser, page }) => {
  test.setTimeout(90000)
  const tempUser = await createThrowawayUser(browser, 'pwreportaction')

  await escalateThrowawayUserReport(page, tempUser.username)

  await page.goto('/admin/reports')
  const reportCard = page.locator('article').filter({ hasText: tempUser.username }).first()
  await expect(reportCard).toBeVisible({ timeout: 30000 })

  await reportCard.getByRole('button', { name: 'Ban 7d' }).click()
  await expect(page.locator('article').filter({ hasText: tempUser.username })).toHaveCount(0, { timeout: 15000 })

  await page.goto('/admin/history')
  await expect(page.locator('article').filter({ hasText: tempUser.username }).first()).toBeVisible({ timeout: 15000 })
})