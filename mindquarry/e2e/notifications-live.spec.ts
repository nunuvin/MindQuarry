import { expect, test } from '@playwright/test'

import { authStatePaths } from './auth.shared'
import { createThrowawayUser, installCookieNoticeBypass, sharedPlaywrightPassword, signInWithCredentials } from './test-helpers'

test('live follow notifications update the navbar badge and clear after reading', async ({ browser }) => {
  test.setTimeout(60000)
  const recipient = await createThrowawayUser(browser, 'pwnotify')

  const recipientContext = await browser.newContext({ baseURL: 'http://localhost:3000' })
  const actorContext = await browser.newContext({
    baseURL: 'http://localhost:3000',
    storageState: authStatePaths.member,
  })

  try {
    const recipientPage = await recipientContext.newPage()
    const actorPage = await actorContext.newPage()

    await signInWithCredentials(recipientPage, {
      username: recipient.username,
      password: sharedPlaywrightPassword,
    })

    await recipientPage.goto('/')
    const recipientBadge = recipientPage.getByRole('link', { name: 'Notifications' }).locator('span')
    await expect(recipientBadge).toHaveCount(0)

    await installCookieNoticeBypass(actorPage)
    await actorPage.goto(`/users/${recipient.username}`)
    await actorPage.getByRole('button', { name: 'Follow' }).click()

    await expect(recipientBadge).toHaveText('1', { timeout: 15000 })

    await recipientPage.goto('/notifications')
    await expect(recipientPage.getByRole('heading', { name: 'Recent Activity' })).toBeVisible({ timeout: 15000 })
    await expect(recipientPage.getByText('followed you')).toBeVisible({ timeout: 15000 })
    await expect(recipientBadge).toHaveCount(0, { timeout: 15000 })
  } finally {
    await actorContext.close().catch(() => undefined)
    await recipientContext.close().catch(() => undefined)
  }
})