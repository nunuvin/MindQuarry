import { expect, test } from '@playwright/test'

import { readPlaywrightCredentials } from './auth.shared'
import { authStatePaths } from './auth.shared'
import { createThrowawayUser, installCookieNoticeBypass } from './test-helpers'

test.use({ storageState: authStatePaths.admin })
test.describe.configure({ mode: 'serial' })

test('instance admin history supports intensify and reverse actions for a throwaway user', async ({ browser, page }) => {
  test.setTimeout(60000)
  const tempUser = await createThrowawayUser(browser, 'pwadminhist')
  await installCookieNoticeBypass(page)

  await page.goto('/admin/users')
  const actionForm = page.locator('form').filter({ has: page.getByRole('button', { name: 'Apply Action' }) }).first()

  await actionForm.getByPlaceholder('Exact username').fill(tempUser.username)
  await actionForm.locator('select[name="action_type"]').selectOption({ label: 'Silence user' })
  await actionForm.getByPlaceholder('Reason shown to admins and used for global bans').fill(`Playwright admin history check for ${tempUser.username}`)
  await Promise.all([
    page.waitForURL(/\/admin\/users\?status=restriction-saved/, { timeout: 20000 }),
    actionForm.getByRole('button', { name: 'Apply Action' }).click(),
  ])

  await page.goto('/admin/history')
  const restrictionCard = page.locator('article').filter({ hasText: tempUser.username }).first()
  await expect(restrictionCard).toBeVisible()
  await Promise.all([
    page.waitForURL((url) => url.pathname === '/admin/history' && url.searchParams.get('status') === 'escalated', { timeout: 30000 }),
    restrictionCard.getByRole('button', { name: /Upgrade to ban/ }).click(),
  ])

  const updatedCard = page.locator('article').filter({ hasText: tempUser.username }).first()
  await expect(updatedCard.getByRole('button', { name: /Make permanent/ })).toBeVisible({ timeout: 15000 })
  await Promise.all([
    page.waitForURL((url) => url.pathname === '/admin/history' && url.searchParams.get('status') === 'lifted', { timeout: 30000 }),
    updatedCard.getByRole('button', { name: 'Reverse' }).click(),
  ])

  await expect(page.getByText('Moderation action reversed.')).toBeVisible({ timeout: 15000 })
})

test('quarry moderation history can escalate a seeded restriction to instance admins and reverse it', async ({ browser, page }) => {
  test.setTimeout(60000)
  const tempUser = await createThrowawayUser(browser, 'pwquarryhist')
  await installCookieNoticeBypass(page)

  await page.goto('/q/playwright/settings?tab=bans')
  const scopedActionForm = page.locator('form').filter({ has: page.getByRole('button', { name: 'Apply Action' }) }).first()

  await scopedActionForm.getByPlaceholder('Exact username').fill(tempUser.username)
  await scopedActionForm.locator('select[name="action_type"]').selectOption({ label: 'Silence in this quarry' })
  await scopedActionForm.getByPlaceholder('Reason').fill(`Playwright quarry history check for ${tempUser.username}`)
  await Promise.all([
    page.waitForURL((url) => url.pathname === '/q/playwright/settings' && url.searchParams.get('status') === 'restriction-saved', { timeout: 20000 }),
    scopedActionForm.getByRole('button', { name: 'Apply Action' }).click(),
  ])

  await page.goto('/q/playwright/mod/history')
  const restrictionCard = page.locator('article').filter({ hasText: tempUser.username }).first()
  await expect(restrictionCard).toBeVisible()
  await Promise.all([
    page.waitForURL((url) => url.pathname === '/q/playwright/mod/history' && url.searchParams.get('status') === 'escalated', { timeout: 30000 }),
    restrictionCard.getByRole('button', { name: /Upgrade to ban/ }).click(),
  ])

  const escalatedCard = page.locator('article').filter({ hasText: tempUser.username }).first()
  await expect(escalatedCard.getByRole('button', { name: /Make permanent/ })).toBeVisible({ timeout: 15000 })
  await Promise.all([
    page.waitForURL((url) => url.pathname === '/q/playwright/mod/history' && url.searchParams.get('status') === 'sent-to-instance', { timeout: 30000 }),
    escalatedCard.getByRole('button', { name: 'Escalate to instance admins' }).click(),
  ])

  await page.goto('/admin/reports')
  await expect(page.locator('article').filter({ hasText: tempUser.username }).first()).toBeVisible({ timeout: 30000 })

  await page.goto('/q/playwright/mod/history')
  const finalCard = page.locator('article').filter({ hasText: tempUser.username }).first()
  await Promise.all([
    page.waitForURL((url) => url.pathname === '/q/playwright/mod/history' && url.searchParams.get('status') === 'lifted', { timeout: 30000 }),
    finalCard.getByRole('button', { name: 'Reverse' }).click(),
  ])

  await expect(page.getByText('Moderation action reversed.')).toBeVisible({ timeout: 15000 })
})

test('instance admins cannot apply moderation to another instance admin', async ({ page }) => {
  test.setTimeout(60000)
  const credentials = await readPlaywrightCredentials()
  await installCookieNoticeBypass(page)

  await page.goto('/admin/users')
  const actionForm = page.locator('form').filter({ has: page.getByRole('button', { name: 'Apply Action' }) }).first()

  await actionForm.getByPlaceholder('Exact username').fill(credentials.username)
  await actionForm.locator('select[name="action_type"]').selectOption({ label: 'Silence user' })
  await actionForm.getByPlaceholder('Reason shown to admins and used for global bans').fill('Protected target Playwright coverage')

  await Promise.all([
    page.waitForURL(/\/admin\/users\?status=protected-target/, { timeout: 20000 }),
    actionForm.getByRole('button', { name: 'Apply Action' }).click(),
  ])

  await expect(page.getByText('Instance admins cannot moderate protected staff targets.')).toBeVisible({ timeout: 15000 })
})