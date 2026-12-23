import { test, expect, type Page } from '@playwright/test'
import { submitPasswordSignIn } from './support/signIn'
import { NAV_PATHS } from '../src/app/shell/navigation'
import { REDIRECTS } from '../src/app/routes'

/**
 * Every page the navigation links to (six destinations, their tabs, and
 * Settings) renders for a platform admin in English and Chinese with no
 * console errors, no failed API calls and no 404 page; every legacy URL lands
 * on its canonical route with its query string. Needs a seeded local stack:
 *   npm run db:reset:local && npm run dev:all
 *   E2E_DEMO_PASSWORD=demo2026 npx playwright test navigation
 */
const PATHS = [...NAV_PATHS]

// Benign browser noise that is not an app error.
const IGNORED = [/Download the React DevTools/, /\[vite\]/]

async function signIn(page: Page, lang: 'en' | 'zh') {
  await page.addInitScript((l) => {
    try {
      localStorage.setItem('aeiforo_lng', l)
    } catch {
      /* ignore */
    }
  }, lang)
  await page.goto('/login')
  await submitPasswordSignIn(page, 'admin@aeiforo.com')
  await expect(page).toHaveURL(/\/$/, { timeout: 20_000 })
}

for (const lang of ['en', 'zh'] as const) {
  test.describe(`navigation (${lang})`, () => {
    test.skip(!process.env.E2E_DEMO_PASSWORD, 'No demo password — needs the seeded local stack')
    test.describe.configure({ mode: 'serial' })

    test(`every navigation route renders cleanly as admin (${lang})`, async ({ page }) => {
      test.setTimeout(240_000)
      const problems: string[] = []
      let current = ''
      page.on('console', (m) => {
        if (m.type() === 'error' && !IGNORED.some((r) => r.test(m.text())))
          problems.push(`${current} console: ${m.text()}`)
      })
      page.on('pageerror', (e) => problems.push(`${current} pageerror: ${e.message}`))
      page.on('response', (r) => {
        if (r.url().includes('/api/') && (r.status() >= 500 || r.status() === 404))
          problems.push(`${current} ${r.status()} ${r.url()}`)
      })

      await signIn(page, lang)
      await expect(page.locator('html')).toHaveAttribute('lang', lang === 'zh' ? 'zh-CN' : 'en')

      for (const path of PATHS) {
        current = path
        await page.goto(path)
        await page.waitForLoadState('networkidle')
        await expect(page.locator('main')).toBeVisible()
        expect(new URL(page.url()).pathname, `${path} redirected`).toBe(path)
        await expect(page.getByText(/page not found|页面不存在/i), `${path} is a 404`).toHaveCount(0)
      }
      expect(problems, problems.join('\n')).toEqual([])
    })

    test(`the sidebar holds the six destinations, the beta preview and the gear (${lang})`, async ({ page }) => {
      await signIn(page, lang)
      const nav = page.locator('aside nav')
      await expect(nav.locator('a[data-nav]')).toHaveText(
        lang === 'zh'
          ? [/工作台/, /规划/, /数据填报/, /审核审批/, /报告编制/, /数据洞察/, /智能报告.*内测/]
          : [/Home/, /Plan/, /Collect/, /Review/, /Report/, /Insights/, /Future Reporting.*Beta/],
      )
      await expect(page.locator('aside a[data-nav="settings"]')).toBeVisible()
      // A destination opens its hub: the tab bar sits above the page and the URL is the first tab's.
      await nav.locator('a[data-nav="review"]').click()
      await expect(page).toHaveURL(/\/workflow\/review$/)
      await expect(page.locator('[data-hub="review"]')).toBeVisible()
      await page.locator('[data-hub="review"] [data-hub-tab="progress"]').click()
      await expect(page).toHaveURL(/\/workflow$/)
      await expect(nav.locator('a[data-nav="review"]')).toHaveAttribute('aria-current', 'page')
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

  test('keep their query string', async ({ page }) => {
    await signIn(page, 'en')
    await page.goto('/work/review?scope=all')
    await expect
      .poll(() => new URL(page.url()).pathname + new URL(page.url()).search)
      .toBe('/workflow/review?scope=all')
  })
})
