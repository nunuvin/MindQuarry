import { expect, test } from '@playwright/test'

import { authStatePaths } from './auth.shared'
import { installCookieNoticeBypass, setHiddenRichTextInput, uniqueValue } from './test-helpers'

test.use({ storageState: authStatePaths.admin })
test.describe.configure({ mode: 'serial' })

test('seeded admin can open a direct conversation and send a message', async ({ page }) => {
  await installCookieNoticeBypass(page)

  await page.goto('/messages')
  await expect(page.getByRole('heading', { name: 'Inbox' })).toBeVisible()

  await page.getByPlaceholder('Who do you want to chat with?').fill('playwright1')
  await Promise.all([
    page.waitForURL(/\/messages\/.+/, { timeout: 20000 }),
    page.getByRole('button', { name: 'Open Conversation' }).click(),
  ])

  await expect(page).toHaveURL(/\/messages\/.+/)
  await expect(page.getByRole('heading', { name: 'playwright1' })).toBeVisible({ timeout: 15000 })

  const messageBody = `Direct message ${uniqueValue('dm')}`
  await setHiddenRichTextInput(page, `<p>${messageBody}</p>`)
  await page.getByRole('button', { name: 'Send' }).click()

  await expect(page.getByText(messageBody)).toBeVisible()
})

test('seeded admin can create a group chat with the seeded moderator and member', async ({ page }) => {
  await installCookieNoticeBypass(page)

  await page.goto('/messages/new')
  await expect(page.getByRole('heading', { name: 'Create Group Chat' })).toBeVisible()

  const groupName = `Playwright group ${uniqueValue('group')}`
  await page.getByLabel('Group Name').fill(groupName)

  const participantsInput = page.getByLabel('Participants')
  await participantsInput.fill('playwright1')
  await participantsInput.press('Space')
  await expect(page.locator('input[type="hidden"][name="participants"][value="playwright1"]')).toHaveCount(1, { timeout: 15000 })

  await participantsInput.fill('playwright2')
  await participantsInput.press('Space')
  await expect(page.locator('input[type="hidden"][name="participants"][value="playwright2"]')).toHaveCount(1, { timeout: 15000 })

  await Promise.all([
    page.waitForURL(/\/messages\/.+/, { timeout: 20000 }),
    page.getByRole('button', { name: 'Init Group' }).click(),
  ])

  await expect(page).toHaveURL(/\/messages\/.+/)
  await expect(page.getByRole('heading', { name: groupName })).toBeVisible({ timeout: 15000 })
  await expect(page.getByText('Group chat')).toBeVisible({ timeout: 15000 })
})