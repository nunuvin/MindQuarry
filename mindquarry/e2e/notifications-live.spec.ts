import { expect, test } from '@playwright/test'

import { authStatePaths } from './auth.shared'
import { createThrowawayUser, installCookieNoticeBypass, setHiddenRichTextInput, sharedPlaywrightPassword, signInWithCredentials, uniqueValue } from './test-helpers'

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

test('direct messages update the recipient notification badge and notification feed', async ({ browser }) => {
  test.setTimeout(90000)
  const recipient = await createThrowawayUser(browser, 'pwdmnotify')

  const recipientContext = await browser.newContext({ baseURL: 'http://localhost:3000' })
  const actorContext = await browser.newContext({
    baseURL: 'http://localhost:3000',
    storageState: authStatePaths.admin,
  })

  try {
    const recipientPage = await recipientContext.newPage()
    const actorPage = await actorContext.newPage()
    const messageBody = `Direct notify ${uniqueValue('msg')}`

    await signInWithCredentials(recipientPage, {
      username: recipient.username,
      password: sharedPlaywrightPassword,
    })

    await recipientPage.goto('/')
    const recipientBadge = recipientPage.getByRole('link', { name: 'Notifications' }).locator('span')
    await expect(recipientBadge).toHaveCount(0)

    await installCookieNoticeBypass(actorPage)
    await actorPage.goto('/messages')
    await actorPage.getByPlaceholder('Who do you want to chat with?').fill(recipient.username)
    await Promise.all([
      actorPage.waitForURL(/\/messages\/.+/, { timeout: 20000 }),
      actorPage.getByRole('button', { name: 'Open Conversation' }).click(),
    ])

    await setHiddenRichTextInput(actorPage, `<p>${messageBody}</p>`)
    await actorPage.getByRole('button', { name: 'Send' }).click()
    await expect(actorPage.getByText(messageBody)).toBeVisible({ timeout: 15000 })

    await expect(recipientBadge).toHaveText('1', { timeout: 15000 })

    await recipientPage.goto('/notifications')
    await expect(recipientPage.getByText('sent you a direct message')).toBeVisible({ timeout: 15000 })
    await expect(recipientPage.getByText(messageBody)).toBeVisible({ timeout: 15000 })
  } finally {
    await actorContext.close().catch(() => undefined)
    await recipientContext.close().catch(() => undefined)
  }
})

test('group messages update the recipient notification badge and notification feed', async ({ browser }) => {
  test.setTimeout(90000)
  const recipient = await createThrowawayUser(browser, 'pwgroupnotify')

  const recipientContext = await browser.newContext({ baseURL: 'http://localhost:3000' })
  const actorContext = await browser.newContext({
    baseURL: 'http://localhost:3000',
    storageState: authStatePaths.admin,
  })

  try {
    const recipientPage = await recipientContext.newPage()
    const actorPage = await actorContext.newPage()
    const groupName = `Playwright notify ${uniqueValue('group')}`
    const messageBody = `Group notify ${uniqueValue('msg')}`

    await signInWithCredentials(recipientPage, {
      username: recipient.username,
      password: sharedPlaywrightPassword,
    })

    await recipientPage.goto('/')
    const recipientBadge = recipientPage.getByRole('link', { name: 'Notifications' }).locator('span')
    await expect(recipientBadge).toHaveCount(0)

    await installCookieNoticeBypass(actorPage)
    await actorPage.goto('/messages/new')
    await actorPage.getByLabel('Group Name').fill(groupName)

    const participantsInput = actorPage.getByLabel('Participants')
    await participantsInput.fill(recipient.username)
    await participantsInput.press('Space')
    await expect(actorPage.locator(`input[type="hidden"][name="participants"][value="${recipient.username}"]`)).toHaveCount(1, { timeout: 15000 })

    await Promise.all([
      actorPage.waitForURL(/\/messages\/.+/, { timeout: 20000 }),
      actorPage.getByRole('button', { name: 'Init Group' }).click(),
    ])

    await setHiddenRichTextInput(actorPage, `<p>${messageBody}</p>`)
    await actorPage.getByRole('button', { name: 'Send' }).click()
    await expect(actorPage.getByText(messageBody)).toBeVisible({ timeout: 15000 })

    await expect(recipientBadge).toHaveText('1', { timeout: 15000 })

    await recipientPage.goto('/notifications')
    await expect(recipientPage.getByText(`sent a message in ${groupName}`)).toBeVisible({ timeout: 15000 })
    await expect(recipientPage.getByText(messageBody)).toBeVisible({ timeout: 15000 })
  } finally {
    await actorContext.close().catch(() => undefined)
    await recipientContext.close().catch(() => undefined)
  }
})