import type { Browser, Page } from '@playwright/test'

export const playwrightBaseUrl = 'http://localhost:3000'
export const sharedPlaywrightPassword = 'Playwright_1'

export async function installCookieNoticeBypass(page: Page) {
  await page.addInitScript(() => {
    window.localStorage.setItem('mq.cookie.notice.dismissed', 'true')
  })
}

export function uniqueValue(prefix: string) {
  return `${prefix}${Date.now().toString(36)}${Math.floor(Math.random() * 1679616).toString(36).padStart(4, '0')}`
}

export async function setHiddenRichTextInput(page: Page, html: string, name = 'body') {
  await page.locator(`input[name="${name}"]`).evaluate((element, value) => {
    const input = element as HTMLInputElement
    input.value = value as string
    input.dispatchEvent(new Event('input', { bubbles: true }))
    input.dispatchEvent(new Event('change', { bubbles: true }))
  }, html)
}

export async function createThrowawayUser(browser: Browser, prefix: string) {
  const username = uniqueValue(prefix).toLowerCase()
  const email = `${username}@example.com`
  const context = await browser.newContext({
    baseURL: playwrightBaseUrl,
    storageState: {
      cookies: [],
      origins: [],
    },
  })

  try {
    const page = await context.newPage()
    await installCookieNoticeBypass(page)
    await page.goto('/signup')

    const response = await page.evaluate(async ({ nextUsername, nextEmail, nextPassword }) => {
      const signupResponse = await fetch('/api/auth/sign-up/email', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          name: nextUsername,
          username: nextUsername,
          email: nextEmail,
          password: nextPassword,
        }),
      })

      return {
        ok: signupResponse.ok,
        status: signupResponse.status,
        body: await signupResponse.text(),
      }
    }, {
      nextUsername: username,
      nextEmail: email,
      nextPassword: sharedPlaywrightPassword,
    })

    if (!response.ok) {
      throw new Error(`Failed to create throwaway user ${username} (${response.status}): ${response.body}`)
    }

    return {
      username,
      email,
      password: sharedPlaywrightPassword,
    }
  } finally {
    await context.close()
  }
}

export async function signInWithCredentials(page: Page, credentials: { username: string; password: string }) {
  await installCookieNoticeBypass(page)
  await page.goto('/login')
  await page.getByLabel('Username or Email').fill(credentials.username)
  await page.locator('#password').fill(credentials.password)
  await Promise.all([
    page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 20000 }),
    page.getByRole('button', { name: 'Sign in' }).click(),
  ])
}