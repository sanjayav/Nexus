import { test, expect, type Page } from '@playwright/test'
import { ADMIN_TRAY, NAV } from '../src/app/shell/navigation'
import { REDIRECTS } from '../src/app/routes'

/**
 * Every sidebar and admin-tray route renders for a platform admin in English
 * and Chinese with no console errors, no failed API calls and no 404 page;
 * every legacy URL lands on its canonical route. Needs a seeded local stack:
 *   npm run db:reset:local && npm run dev:all
 *   E2E_DEMO_PASSWORD=demo2026 npx playwright test navigation
 */
const PATHS = [...NAV.flatMap(g => g.items.map(i => i.path)), ...ADMIN_TRAY.map(i => i.path)]

// Benign browser noise that is not an app error.
const IGNORED = [/Download the React DevTools/, /\[vite\]/]

async function signIn(page: Page, lang: 'en' | 'zh') {
  await page.addInitScript(l => { try { localStorage.setItem('aeiforo_lng', l) } catch { /* ignore */ } }, lang)
  await page.goto('/login')
  await page.locator('#email').fill('admin@aeiforo.com')
  await page.locator('input[type="password"]').first().fill(process.env.E2E_DEMO_PASSWORD!)
  await page.locator('form button[type="submit"]').first().click()
  await expect(page).toHaveURL(/\/$/, { timeout: 20_000 })
}

for (const lang of ['en', 'zh'] as const) {
  test.describe(`navigation (${lang})`, () => {
    test.skip(!process.env.E2E_DEMO_PASSWORD, 'No demo password — needs the seeded local stack')
    test.describe.configure({ mode: 'serial' })

    test(`every sidebar route renders cleanly as admin (${lang})`, async ({ page }) => {
      test.setTimeout(240_000)
      const problems: string[] = []
      let current = ''
      page.on('console', m => {
        if (m.type() === 'error' && !IGNORED.some(r => r.test(m.text()))) problems.push(`${current} console: ${m.text()}`)
      })
      page.on('pageerror', e => problems.push(`${current} pageerror: ${e.message}`))
      page.on('response', r => {
        if (r.url().includes('/api/') && (r.status() >= 500 || r.status() === 404)) problems.push(`${current} ${r.status()} ${r.url()}`)
      })

      await signIn(page, lang)
      await expect(page.locator('html')).toHaveAttribute('lang', lang === 'zh' ? 'zh-CN' : 'en')

      for (const path of PATHS) {
        current = path
        await page.goto(path)
        await page.waitForLoadState('networkidle')
        await expect(page.locator('main')).toBeVisible()
        expect(new URL(page.url()).pathname, `${path} redirected`).toBe(path)
        await expect(page.getByText(/page not found|页面未找到/i), `${path} is a 404`).toHaveCount(0)
      }
      expect(problems, problems.join('\n')).toEqual([])
    })
  })
}

test.describe('legacy URLs', () => {
  test.skip(!process.env.E2E_DEMO_PASSWORD, 'No demo password — needs the seeded local stack')

  test('redirect to their canonical route', async ({ page }) => {
    await signIn(page, 'en')
    for (const [from, to] of Object.entries(REDIRECTS)) {
      await page.goto(from)
      await expect.poll(() => new URL(page.url()).pathname, { message: from }).toBe(to)
    }
  })
})
