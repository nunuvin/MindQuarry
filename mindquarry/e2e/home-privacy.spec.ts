import { expect, test } from '@playwright/test'
import {
  createThrowawayUser,
  installCookieNoticeBypass,
  signInWithCredentials,
} from './test-helpers'

test('members-only quarry posts do not leak into the anonymous home feed', async ({ browser, page }) => {
  test.setTimeout(90000)
  const suffix = Date.now()
  const quarryName = `feedprivacy${suffix}`
  const queryTitle = `Members leak check ${suffix}`
  const author = await createThrowawayUser(browser, 'feedprivacy')

  await signInWithCredentials(page, { username: author.username, password: author.password })
  await installCookieNoticeBypass(page)

  await page.goto('/q/new')
  await page.getByLabel('Quarry Name').fill(quarryName)
  await page.getByLabel('Description').fill('Playwright-created members-only quarry for feed privacy regression coverage.')
  await page.getByLabel('Visibility').selectOption('members')
  await Promise.all([
    page.waitForURL((url) => url.pathname === `/q/${quarryName}`, { timeout: 30000 }),
    page.getByRole('button', { name: 'Create Quarry' }).click(),
  ])

  await page.goto(`/q/${quarryName}/submit`)
  await page.getByLabel('Title').fill(queryTitle)
  await page.locator('[contenteditable="true"]').first().click()
  await page.keyboard.type(`${queryTitle} body`)
  await expect(page.locator('input[name="body"]')).not.toHaveValue('')
  await Promise.all([
    page.waitForURL((url) => (
      new RegExp(`/q/${quarryName}/query/`).test(url.pathname)
        || (url.pathname === `/q/${quarryName}` && url.searchParams.get('queued') === 'query')
    ), { timeout: 60000 }),
    page.getByRole('button', { name: 'Post Query' }).click(),
  ])

  const anonymousContext = await browser.newContext({
    storageState: {
      cookies: [],
      origins: [],
    },
  })
  const anonymousPage = await anonymousContext.newPage()

  try {
    await installCookieNoticeBypass(anonymousPage)
    await anonymousPage.goto('/')
    await expect(anonymousPage).toHaveURL(/\/$/)
    await expect(anonymousPage.getByText(queryTitle)).toHaveCount(0)
  } finally {
    await anonymousContext.close()
  }
})