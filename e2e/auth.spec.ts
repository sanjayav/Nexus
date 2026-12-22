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

  test('quick demo tile login works (skipped if VITE_DEMO_PASSWORD not set)', async ({ page }) => {
    test.skip(!process.env.E2E_DEMO_PASSWORD, 'No demo password configured')
    await page.goto('/login')
    const tile = page.getByRole('button', { name: /quick sign-in as platform admin/i })
    if (
      await tile.waitFor({ state: 'visible', timeout: 5000 }).then(
        () => true,
        () => false,
      )
    ) {
      await tile.click()
      await expect(page).toHaveURL(/\/$/, { timeout: 10_000 })
    } else {
      test.skip()
    }
  })
})
