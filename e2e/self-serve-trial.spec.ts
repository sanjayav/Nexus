import { test, expect, type Browser, type Page } from '@playwright/test'
import { submitPasswordSignIn } from './support/signIn'

/**
 * Self-serve free trial, end to end, on the seeded local stack:
 *
 *   1. a newcomer signs up from /login → /signup, verifies the e-mailed code
 *      (000000 in demo mode: no e-mail provider outside production) and lands
 *      on the setup checklist with the trial banner;
 *   2. trial@brightwater.example (12 days left) sees the banner and requests
 *      the full platform;
 *   3. expired@kestrel.example sees the read-only notice, and a change is
 *      refused with 402 trial_expired;
 *   4. the operator converts Brightwater's request in the console; after
 *      signing in again the client has no trial banner.
 *
 *   Needs a freshly seeded database (the requests and conversion change the
 *   seeded trial organisations); `npm run e2e:stack` resets it first:
 *   npm run build && npm run e2e:stack -- e2e/self-serve-trial.spec.ts
 */
const RUN = Date.now().toString(36)
const PASSWORD = 'Trial-2026-ok'

async function freshPage(browser: Browser, lang: 'en' | 'zh' = 'en'): Promise<Page> {
  const ctx = await browser.newContext()
  await ctx.addInitScript((l) => {
    try {
      localStorage.setItem('aeiforo_lng', l)
    } catch {
      /* ignore */
    }
  }, lang)
  return ctx.newPage()
}

async function signIn(page: Page, email: string) {
  await page.goto('/login')
  await expect(page.locator('#email')).toBeVisible()
  await submitPasswordSignIn(page, email)
  await expect(page).not.toHaveURL(/\/login/, { timeout: 20_000 })
}

test.describe('self-serve free trial', () => {
  test.skip(!process.env.E2E_DEMO_PASSWORD, 'Needs the seeded local stack (E2E_DEMO_PASSWORD)')
  test.describe.configure({ mode: 'serial' })

  test('a newcomer signs up, verifies and lands on setup with the trial banner', async ({ browser }) => {
    test.setTimeout(90_000)
    const page = await freshPage(browser)
    await page.goto('/login')
    await page.getByTestId('start-trial').click()
    await expect(page).toHaveURL(/\/signup$/)

    // Consent is required before anything is sent.
    await page.locator('#signup-name').fill('Lin Wei')
    await page.locator('#signup-email').fill(`lin.${RUN}@harbour.example`)
    await page.locator('#signup-company').fill(`Harbour Renewables ${RUN}`)
    await page.locator('#signup-password').fill(PASSWORD)
    await page.getByTestId('signup-submit').click()
    await expect(page.getByText('Please agree to the terms to continue.')).toBeVisible()
    await page.getByTestId('signup-consent').check()
    await page.getByTestId('signup-submit').click()

    await expect(page).toHaveURL(/\/signup\/verify$/, { timeout: 20_000 })
    await expect(page.getByTestId('signup-demo-hint')).toContainText('000000')
    await page.getByTestId('code-input').fill('000000')
    await expect(page.getByTestId('signup-success')).toBeVisible({ timeout: 20_000 })
    await expect(page).toHaveURL(/\/setup$/, { timeout: 20_000 })

    const banner = page.getByTestId('trial-banner')
    await expect(banner).toBeVisible({ timeout: 20_000 })
    await expect(banner).toHaveAttribute('data-state', 'calm')
    await expect(banner).toContainText(/Free trial — (89|90) days left/)
    await page.context().close()
  })

  test('a trialling admin sees the banner and requests the full platform', async ({ browser }) => {
    test.setTimeout(90_000)
    const page = await freshPage(browser)
    await signIn(page, 'trial@brightwater.example')
    const banner = page.getByTestId('trial-banner')
    await expect(banner).toBeVisible({ timeout: 20_000 })
    await expect(banner).toContainText('12 days left')

    await page.getByTestId('trial-banner-cta').click()
    await expect(page).toHaveURL(/\/settings\/workspace-access$/)
    await expect(page.getByTestId('trial-status')).toHaveAttribute('data-state', 'trial')
    await expect(page.locator('main')).not.toContainText(/price|upgrade/i)

    await page.getByTestId('request-seats').fill('40')
    await page.getByTestId('request-message').fill('Group roll-out across our three sites.')
    await page.getByTestId('request-submit').click()
    await expect(page.getByTestId('open-request')).toContainText('Request sent', { timeout: 20_000 })
    await expect(banner).toContainText('Your request for the full platform is with our team.', { timeout: 20_000 })
    await page.context().close()
  })

  test('an expired trial is read-only: notice shown, changes refused', async ({ browser }) => {
    test.setTimeout(90_000)
    const page = await freshPage(browser)
    await signIn(page, 'expired@kestrel.example')
    const banner = page.getByTestId('trial-banner')
    await expect(banner).toHaveAttribute('data-state', 'expired', { timeout: 20_000 })
    await expect(banner).toContainText('Your free trial has ended')

    await page.goto('/settings/workspace-access')
    await expect(page.getByTestId('trial-status')).toHaveAttribute('data-state', 'expired', { timeout: 20_000 })

    // Any organisation write is refused by the server while the trial has ended.
    const result = await page.evaluate(async () => {
      const res = await fetch('/api/org', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('aeiforo_token') ?? ''}`,
        },
        body: JSON.stringify({
          action: 'add-comment',
          assignment_id: '00000000-0000-0000-0000-000000000000',
          body: 'x',
        }),
      })
      return { status: res.status, body: (await res.json()) as { code?: string } }
    })
    expect(result.status).toBe(402)
    expect(result.body.code).toBe('trial_expired')
    await page.context().close()
  })

  test('the operator converts the request; the client banner is gone after signing in again', async ({ browser }) => {
    test.setTimeout(120_000)
    const op = await freshPage(browser)
    await signIn(op, 'ops@aeiforo.com')
    await expect(op).toHaveURL(/\/console$/)
    const brightwater = op.locator('[data-tenant="Brightwater Foods"]')
    await expect(brightwater.getByTestId('trial-badge')).toContainText('12 days left')

    await op.getByRole('tab', { name: /Full-platform requests/ }).click()
    await expect(op.getByTestId('console-requests')).toBeVisible()
    await op.locator('[data-request="Brightwater Foods"]').click()
    const sheet = op.getByTestId('request-sheet')
    await expect(sheet).toContainText('trial@brightwater.example')
    await expect(sheet.getByTestId('convert-seats')).toHaveValue('40')
    await sheet.getByTestId('convert-submit').click()
    await expect(op.getByText('Brightwater Foods now has the full platform')).toBeVisible({ timeout: 20_000 })
    await op.context().close()

    const client = await freshPage(browser)
    await signIn(client, 'trial@brightwater.example')
    await client.goto('/settings/workspace-access')
    await expect(client.getByTestId('trial-status')).toHaveAttribute('data-state', 'full', { timeout: 20_000 })
    await expect(client.getByTestId('trial-banner')).toHaveCount(0)
    await client.context().close()
  })
})
