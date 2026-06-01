import { expect, test, type BrowserContext, type Page } from '@playwright/test'

import { authStatePaths } from './auth.shared'
import { installCookieNoticeBypass, playwrightBaseUrl, setHiddenRichTextInput, uniqueValue } from './test-helpers'

async function openAuthedPage(browser: Parameters<typeof test>[0]['browser'], storageState: string) {
  const context = await browser.newContext({
    baseURL: playwrightBaseUrl,
    storageState,
  })
  const page = await context.newPage()
  await installCookieNoticeBypass(page)
  return { context, page }
}

async function expectAccessBadge(page: Page, url: string, title: string, expectedLevel: string, expectedBadge: string) {
  await page.goto(url)
  const card = page.locator(`[data-access-level="${expectedLevel}"]`).filter({ hasText: title }).first()
  await expect(card).toBeVisible({ timeout: 20000 })
  await expect(card.getByText(expectedBadge, { exact: true })).toBeVisible({ timeout: 15000 })
}

async function deleteQueryFromDiscussionPage(page: Page, expectedReturnPath: string) {
  await page.getByText('Actions', { exact: true }).click()
  await Promise.all([
    page.waitForURL((url) => url.pathname === expectedReturnPath, { timeout: 20000 }),
    page.getByRole('button', { name: 'Delete Query' }).click(),
  ])
}

test.describe('discovery access reasons', () => {
  test.describe.configure({ mode: 'serial' })

  test('member, moderator, and admin see matching access reasons in search, home, and quarry listings', async ({ browser }) => {
    test.setTimeout(120000)
    const queryTitle = uniqueValue('playwright_visibility_reason_')
    let adminContext: BrowserContext | null = null
    let moderatorContext: BrowserContext | null = null
    let memberContext: BrowserContext | null = null
    let adminPage: Page | null = null
    let createdQueryUrl = ''

    try {
      const adminSession = await openAuthedPage(browser, authStatePaths.admin)
      adminContext = adminSession.context
      adminPage = adminSession.page

      await adminPage.goto('/q/playwright/submit')
      await adminPage.getByLabel('Title').fill(queryTitle)
      await setHiddenRichTextInput(adminPage, `<p>${queryTitle} body</p>`)
      await adminPage.locator('[contenteditable="true"]').first().click()
      await adminPage.keyboard.type(`${queryTitle} body`)
      await expect(adminPage.locator('input[name="body"]')).not.toHaveValue('')
      await Promise.all([
        adminPage.waitForURL((url) => (
          /\/q\/playwright\/query\//.test(url.pathname)
            || (url.pathname === '/q/playwright' && url.searchParams.get('queued') === 'query')
        ), { timeout: 60000 }),
        adminPage.getByRole('button', { name: 'Post Query' }).click(),
      ])

      if (/\/q\/playwright\/query\//.test(adminPage.url())) {
        createdQueryUrl = adminPage.url()
      } else {
        await adminPage.getByRole('link', { name: queryTitle }).click()
        await adminPage.waitForURL((url) => /\/q\/playwright\/query\//.test(url.pathname), { timeout: 60000 })
        createdQueryUrl = adminPage.url()
      }

      const moderatorSession = await openAuthedPage(browser, authStatePaths.moderator)
      moderatorContext = moderatorSession.context
      await expectAccessBadge(moderatorSession.page, `/search?q=${encodeURIComponent(queryTitle)}`, queryTitle, 'staff', 'Quarry Staff')
      await expectAccessBadge(moderatorSession.page, '/', queryTitle, 'staff', 'Quarry Staff')
      await expectAccessBadge(moderatorSession.page, '/q/playwright', queryTitle, 'staff', 'Quarry Staff')

      const memberSession = await openAuthedPage(browser, authStatePaths.member)
      memberContext = memberSession.context
      await expectAccessBadge(memberSession.page, `/search?q=${encodeURIComponent(queryTitle)}`, queryTitle, 'members', 'Member')
      await expectAccessBadge(memberSession.page, '/', queryTitle, 'members', 'Member')
      await expectAccessBadge(memberSession.page, '/q/playwright', queryTitle, 'members', 'Member')

      await expectAccessBadge(adminPage, `/search?q=${encodeURIComponent(queryTitle)}`, queryTitle, 'admin', 'Instance Admin')
      await expectAccessBadge(adminPage, '/', queryTitle, 'admin', 'Instance Admin')
      await expectAccessBadge(adminPage, '/q/playwright', queryTitle, 'admin', 'Instance Admin')
    } finally {
      if (adminPage && createdQueryUrl) {
        await adminPage.goto(createdQueryUrl)
        await deleteQueryFromDiscussionPage(adminPage, '/q/playwright')
      }

      await moderatorContext?.close()
      await memberContext?.close()
      await adminContext?.close()
    }
  })
})