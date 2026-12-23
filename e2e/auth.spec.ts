import { test, expect } from '@playwright/test'

test.describe('auth', () => {
  test('login page renders with all key elements', async ({ page }) => {
    await page.goto('/login')
    await expect(page.getByRole('heading', { name: /sign in/i })).toBeVisible()
    await expect(page.getByLabel(/email/i)).toBeVisible()
    await expect(page.getByLabel(/password/i)).toBeVisible()
    await expect(page.getByRole('button', { name: /sign in/i })).toBeVisible()
    // Forgot password link
    await expect(page.getByRole('link', { name: /forgot password/i })).toBeVisible()
    // Single sign-on entry (disabled until an email is entered / WorkOS is configured)
    await expect(page.getByRole('button', { name: /single sign-on/i })).toBeVisible()
  })

  test('invalid credentials show error', async ({ page }) => {
    await page.goto('/login')
    await page.getByLabel(/email/i).fill('nobody@example.com')
    await page.getByLabel(/password/i).fill('wrongpassword')
    await page.getByRole('button', { name: /sign in/i }).click()
    // The first API call can be slow on a cold dev server; the banner is role="alert".
    await expect(page.getByRole('alert')).toBeVisible({ timeout: 15_000 })
  })

  test('newcomers can start a free trial; an invalid invitation link says so', async ({ page }) => {
    await page.goto('/login')
    await expect(page.getByTestId('start-trial')).toHaveAttribute('href', '/signup')
    await expect(page.getByText(/open the link in your invitation email/i)).toBeVisible()
    await page.goto('/register?token=not-a-token')
    await expect(page.getByRole('heading', { name: /invitation link isn't valid/i })).toBeVisible({ timeout: 15_000 })
  })

  test('forgot password page accepts email and shows confirmation', async ({ page }) => {
    await page.goto('/forgot-password')
    await page.getByLabel(/email/i).fill('test@example.com')
    await page.getByRole('button', { name: /send|reset/i }).click()
    await expect(page.getByRole('heading', { name: /check your email/i })).toBeVisible({ timeout: 15_000 })
  })

  test('the brand panel is shown on a desktop and gives way to the form on a phone', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/login')
    const panel = page.getByTestId('brand-panel')
    await expect(panel).toBeVisible()
    await expect(panel.getByRole('heading', { name: /from source data to a signed-off report/i })).toBeVisible()
    // The diagram is a lazy chunk and decorative.
    await expect(page.getByTestId('brand-canvas')).toHaveAttribute('aria-hidden', 'true')
    await page.setViewportSize({ width: 390, height: 844 })
    await expect(panel).toHaveCount(0)
    await expect(page.getByLabel(/email/i)).toBeVisible()
    // Nothing overflows sideways at 390 px.
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  })

  test('theme and language can be changed on the sign-in page', async ({ page }) => {
    await page.goto('/login')
    const html = page.locator('html')
    const before = await html.getAttribute('data-color-mode')
    await page.getByTestId('auth-theme').click()
    await expect(html).not.toHaveAttribute('data-color-mode', before ?? '')
    await page.getByRole('button', { name: '中文' }).click()
    await expect(page.getByRole('heading', { name: '登录 Nexus' })).toBeVisible()
    await page.getByRole('button', { name: 'EN', exact: true }).click()
    await expect(page.getByRole('heading', { name: /sign in to nexus/i })).toBeVisible()
  })

  test('the password can be revealed, and the form works with the keyboard alone', async ({ page }) => {
    await page.goto('/login')
    const password = page.getByLabel(/^password$/i)
    await page.getByLabel(/email/i).focus()
    await page.keyboard.type('nobody@example.com')
    await page.keyboard.press('Tab')
    // Label row first ("Forgot password?"), then the field itself.
    if (!(await password.evaluate((el) => el === document.activeElement))) await page.keyboard.press('Tab')
    await expect(password).toBeFocused()
    await page.keyboard.type('wrongpassword')
    await page.getByRole('button', { name: /show what you typed/i }).click()
    await expect(password).toHaveAttribute('type', 'text')
    await password.press('Enter')
    await expect(page.getByRole('alert')).toBeVisible({ timeout: 15_000 })
    await expect(password).toHaveAttribute('aria-invalid', 'true')
  })

  test('a two-factor account moves to the code step and can go back', async ({ page }) => {
    await page.route('**/api/auth/login', (route) =>
      route.fulfill({ json: { mfaRequired: true, tempToken: 'e2e-temp-token' } }),
    )
    await page.goto('/login')
    await page.getByLabel(/email/i).fill('someone@example.com')
    await page.getByLabel(/^password$/i).fill('a-password')
    await page.getByRole('button', { name: /^sign in$/i }).click()
    await expect(page.getByRole('heading', { name: /two-factor code/i })).toBeVisible()
    await expect(page.getByTestId('mfa-step')).toBeVisible()
    await page.getByRole('button', { name: /use a different account/i }).click()
    await expect(page.getByRole('heading', { name: /sign in to nexus/i })).toBeVisible()
    await expect(page.getByLabel(/email/i)).toBeVisible()
  })

  test('with reduced motion the page is still and complete', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/login')
    await expect(page.getByTestId('brand-canvas')).toHaveAttribute('data-phase', 'all')
    await expect(page.getByRole('button', { name: /^sign in$/i })).toBeVisible()
    const running = await page.evaluate(
      () =>
        document
          .getAnimations()
          .filter((a) => a.playState === 'running' && a.effect?.getTiming().iterations === Infinity).length,
    )
    expect(running).toBe(0)
  })
})
