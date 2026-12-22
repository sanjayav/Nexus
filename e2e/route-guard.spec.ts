import { test, expect, type Page } from '@playwright/test'
import { submitPasswordSignIn } from './support/signIn'

/**
 * Client route guard (src/app/RouteGuard.tsx): a data contributor who opens
 * an admin URL directly sees the 403 page — in English and Chinese — with a
 * way home, and never the admin screen. The tenant admin opens the same URL.
 *
 *   npm run db:reset:local && npm run dev:all
 *   E2E_BASE_URL=http://localhost:5173 E2E_DEMO_PASSWORD=demo2026 npx playwright test route-guard --workers=1
 */
test.skip(() => !process.env.E2E_DEMO_PASSWORD, 'No demo password — skipping live E2E')

async function signIn(page: Page, email: string, lang: 'en' | 'zh') {
  await page.goto('/login')
  await page.evaluate((l) => localStorage.setItem('aeiforo_lng', l), lang)
  await page.goto('/login')
  await submitPasswordSignIn(page, email)
  await expect(page).not.toHaveURL(/\/login/, { timeout: 15_000 })
  // The first-visit product tour would cover the page (src/app/shell/ProductTour.tsx).
  await page.evaluate(() => {
    const u = JSON.parse(localStorage.getItem('aeiforo_auth_user') ?? '{}') as { id?: string }
    if (u.id) localStorage.setItem(`aeiforo_tour_completed_${u.id}`, '1')
  })
}

test('a data contributor opening /admin/users sees the 403 page and can go home', async ({ page }) => {
  await signIn(page, 'maya@aeiforo.com', 'en')
  await page.goto('/admin/users')
  await expect(page.getByTestId('forbidden-page')).toBeVisible()
  await expect(page.getByRole('heading', { name: "You don't have access to this page" })).toBeVisible()
  await expect(page.getByRole('table')).toHaveCount(0)
  await page.getByRole('link', { name: 'Go to my home page' }).click()
  await expect(page.getByTestId('forbidden-page')).toHaveCount(0)
})

test('the 403 page is in Chinese for a Chinese session', async ({ page }) => {
  await signIn(page, 'maya@aeiforo.com', 'zh')
  await page.goto('/admin/users')
  await expect(page.getByRole('heading', { name: '暂无权限访问此页面' })).toBeVisible()
  await expect(page.getByRole('link', { name: '返回工作台' })).toBeVisible()
})

test('the tenant admin opens /admin/users', async ({ page }) => {
  await signIn(page, 'admin@aeiforo.com', 'en')
  await page.goto('/admin/users')
  await expect(page.getByTestId('forbidden-page')).toHaveCount(0)
  await expect(page.locator('main')).toBeVisible()
})
