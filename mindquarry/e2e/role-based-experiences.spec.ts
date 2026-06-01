import { expect, test } from '@playwright/test'

import { authStatePaths } from './auth.shared'
import { installCookieNoticeBypass } from './test-helpers'

test.describe('instance admin routes', () => {
  test.use({ storageState: authStatePaths.admin })

  test('seeded admin can open the instance admin surfaces', async ({ page }) => {
    await installCookieNoticeBypass(page)

    await page.goto('/admin')
    await expect(page.getByRole('heading', { name: 'Global Admin Panel' })).toBeVisible()

    await page.goto('/admin/users')
    await expect(page.getByRole('heading', { name: 'Global admin management' })).toBeVisible()

    await page.goto('/admin/reports')
    await expect(page.getByRole('heading', { name: 'Global reports queue' })).toBeVisible()

    await page.goto('/admin/history')
    await expect(page.getByRole('heading', { name: 'Admin history' })).toBeVisible()
  })

  test('seeded admin can find the seeded members-only quarry in search', async ({ page }) => {
    await installCookieNoticeBypass(page)

    await page.goto('/search?q=q:playwright')

    await expect(page.getByRole('heading', { name: 'Find quarries, queries, and people' })).toBeVisible()
    await expect(page.getByText('q/playwright')).toBeVisible({ timeout: 15000 })
  })
})

test.describe('quarry role experiences', () => {
  test.describe('moderator', () => {
    test.use({ storageState: authStatePaths.moderator })

    test('moderator can access quarry moderation routes but not settings', async ({ page }) => {
      await installCookieNoticeBypass(page)

      await page.goto('/q/playwright')
      await expect(page.getByRole('heading', { name: 'q/playwright' })).toBeVisible()
      await expect(page.getByRole('link', { name: 'Mod Queue' }).first()).toBeVisible()
      await expect(page.getByRole('link', { name: 'Mod History' }).first()).toBeVisible()
      await expect(page.getByRole('link', { name: 'Quarry Settings' })).toHaveCount(0)

      await page.goto('/q/playwright/mod/queue')
      await expect(page.getByRole('heading', { name: 'Mod Queue' })).toBeVisible()

      await page.goto('/q/playwright/mod/history')
      await expect(page.getByRole('heading', { name: 'History', exact: true })).toBeVisible()
    })
  })

  test.describe('member', () => {
    test.use({ storageState: authStatePaths.member })

    test('member can open the members-only quarry but does not see moderation controls', async ({ page }) => {
      await installCookieNoticeBypass(page)

      await page.goto('/q/playwright')
      await expect(page.getByRole('heading', { name: 'q/playwright' })).toBeVisible()
      await expect(page.getByRole('link', { name: 'Submit Query' }).first()).toBeVisible()
      await expect(page.getByRole('link', { name: 'Mod Queue' })).toHaveCount(0)
      await expect(page.getByRole('link', { name: 'Mod History' })).toHaveCount(0)
      await expect(page.getByRole('link', { name: 'Quarry Settings' })).toHaveCount(0)
    })
  })

  test.describe('outsider', () => {
    test.use({ storageState: authStatePaths.outsider })

    test('authenticated non-member is blocked from the members-only quarry', async ({ page }) => {
      await installCookieNoticeBypass(page)

      await page.goto('/q/playwright')
      await expect(page.getByRole('heading', { name: 'Members-only Quarry' })).toBeVisible()
      await expect(page.getByText('You must be a member to view its contents or participate.')).toBeVisible()
    })

    test('authenticated non-member cannot discover the members-only quarry in search', async ({ page }) => {
      await installCookieNoticeBypass(page)

      await page.goto('/search?q=q:playwright')
      await expect(page.getByRole('heading', { name: 'Find quarries, queries, and people' })).toBeVisible()
      await expect(page.getByText('q/playwright')).toHaveCount(0)
    })
  })
})