import { expect, test, type APIRequestContext, type Page, type Response } from '@playwright/test'

/**
 * Password sign-in for the live-stack specs. Sign-in is limited per IP
 * (10 / minute, fixed windows: server/platform/rateLimit.ts) and a full run
 * signs in far more often than that, so a 429 is waited out (Retry-After)
 * and the attempt repeated, with the test's timeout extended by the wait.
 */
const ATTEMPTS = 3

async function waitOut(res: { headers(): Record<string, string> }): Promise<void> {
  const waitMs = Number(res.headers()['retry-after'] ?? 60) * 1000 + 500
  test.info().setTimeout(test.info().timeout + waitMs)
  await new Promise((resolve) => setTimeout(resolve, waitMs))
}

/**
 * Fill and submit the sign-in form on the current /login page; resolves with
 * the successful POST /api/auth/login response (asserted 200).
 */
export async function submitPasswordSignIn(
  page: Page,
  email: string,
  password: string = process.env.E2E_DEMO_PASSWORD ?? '',
): Promise<Response> {
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    await page.locator('#email').fill(email)
    await page.locator('input[type="password"]').first().fill(password)
    const pending = page.waitForResponse((r) => r.url().includes('/api/auth/login'))
    await page.locator('form button[type="submit"]').first().click()
    const res = await pending
    if (res.status() !== 429) {
      expect(res.status(), `sign-in ${email}`).toBe(200)
      return res
    }
    await waitOut(res)
  }
  throw new Error(`sign-in for ${email} kept hitting the rate limit`)
}

/** POST /api/auth/login without a browser; resolves with the session token. */
export async function apiSignIn(
  request: APIRequestContext,
  email: string,
  password: string = process.env.E2E_DEMO_PASSWORD ?? '',
): Promise<string> {
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    const res = await request.post('/api/auth/login', { data: { email, password } })
    if (res.status() !== 429) {
      expect(res.status(), `login ${email}`).toBe(200)
      return ((await res.json()) as { token: string }).token
    }
    await waitOut(res)
  }
  throw new Error(`login for ${email} kept hitting the rate limit`)
}
