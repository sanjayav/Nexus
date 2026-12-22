import { test, expect, type Page } from '@playwright/test'

/**
 * The read-only public demo on the seeded local stack (README §7.10): a visitor
 * opens "Explore the demo workspace" on the sign-in page, explores as the data
 * contributor with one click (no password), sees the demo banner, tries to save
 * a figure, is told it is a read-only demo, and "Start free trial" takes them
 * to sign-up, signed out of the demo.
 *
 *   npm run build && npm run e2e:stack -- e2e/public-demo.spec.ts
 */
async function markTourSeen(page: Page) {
  await page.evaluate(() => {
    const u = JSON.parse(localStorage.getItem('aeiforo_auth_user') ?? '{}') as { id?: string }
    if (u.id) localStorage.setItem(`aeiforo_tour_completed_${u.id}`, '1')
  })
}

test.describe('public demo', () => {
  test.skip(!process.env.E2E_DEMO_PASSWORD, 'Needs the seeded local stack (E2E_DEMO_PASSWORD)')

  test('a visitor explores as a contributor, cannot save, and starts a trial instead', async ({ page }) => {
    test.setTimeout(120_000)
    await page.addInitScript(() => {
      try {
        if (!sessionStorage.getItem('lng-set')) {
          localStorage.setItem('aeiforo_lng', 'en')
          sessionStorage.setItem('lng-set', '1')
        }
      } catch {
        /* ignore */
      }
    })
    await page.goto('/login')
    const toggle = page.getByTestId('demo-explore-toggle')
    await expect(toggle).toContainText('Explore the demo workspace', { timeout: 15_000 })
    await toggle.click()
    const personas = page.getByTestId('demo-personas')
    await expect(personas.getByRole('button').first()).toBeVisible()
    // No password field is involved and no password reaches the browser.
    const signIn = page.waitForResponse((r) => r.url().includes('/api/auth/demo') && r.request().method() === 'POST')
    await personas
      .getByRole('button', { name: /Data Contributor/ })
      .first()
      .click()
    expect((await signIn).status()).toBe(200)
    await expect(page).toHaveURL(/\/$/, { timeout: 20_000 })
    await markTourSeen(page)

    const banner = page.getByTestId('demo-banner')
    await expect(banner).toContainText('Demo workspace — read-only.')
    await expect(page.getByTestId('demo-banner-cta')).toContainText('Start your free 90-day trial')

    // Open one of the contributor's own items and try to save a figure.
    const token = await page.evaluate(() => localStorage.getItem('aeiforo_token') ?? '')
    const mine = (await (
      await page.request.get('/api/org?view=my-assignments', { headers: { authorization: `Bearer ${token}` } })
    ).json()) as Array<{ id: string; question_id: string; status: string }>
    const item = mine.find((a) => a.status === 'not_started' || a.status === 'in_progress')
    expect(item, 'an open item for the demo contributor').toBeTruthy()
    await page.goto(`/data/entry/${item!.question_id}?assignment=${item!.id}`)
    await expect(page.getByTestId('demo-banner')).toBeVisible()
    const refused = page.waitForResponse((r) => r.status() === 403 && r.url().includes('/api/'))
    const field = page.locator('main').locator('input[inputmode="decimal"], input[type="number"], textarea').first()
    await field.fill('1234')
    await field.blur()
    const res = await refused
    expect(((await res.json()) as { code: string }).code).toBe('demo_read_only')

    const dialog = page.getByRole('dialog')
    await expect(dialog).toContainText('This is a read-only demo')
    await expect(dialog).toContainText('Start your free 90-day trial to use Nexus with your own data.')
    await page.getByTestId('demo-start-trial').click()
    await expect(page).toHaveURL(/\/signup$/, { timeout: 15_000 })
    await expect(page.locator('#signup-email')).toBeVisible()
    expect(await page.evaluate(() => localStorage.getItem('aeiforo_token'))).toBeNull()
  })

  test('a demo session reads and refreshes; signing out everywhere is refused', async ({ request }) => {
    const list = (await (await request.get('/api/auth/demo')).json()) as {
      enabled: boolean
      personas: Array<{ id: string; role: string | null }>
    }
    expect(list.enabled).toBe(true)
    const admin = list.personas.find((p) => p.role === 'platform_admin')!
    const s = (await (await request.post('/api/auth/demo', { data: { userId: admin.id } })).json()) as { token: string }
    const auth = { authorization: `Bearer ${s.token}` }
    expect((await request.get('/api/dashboard/home', { headers: auth })).status()).toBe(200)
    expect((await request.post('/api/auth/refresh', { headers: auth })).status()).toBe(200)
    const out = await request.delete('/api/auth/sessions', { headers: auth })
    expect(out.status()).toBe(403)
    expect(((await out.json()) as { code: string }).code).toBe('demo_read_only')
  })
})
