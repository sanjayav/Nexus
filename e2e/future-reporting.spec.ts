import { test, expect, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

/**
 * Future Reporting (beta) in the read-only public demo on the seeded local
 * stack: a visitor opens it from the sidebar, clicks "Report for me", skips
 * through the six stages and reaches the published report with its ways into
 * the product. The module is an illustrative mock, so from the moment it
 * opens the browser must send nothing but GET, and the page must pass the
 * accessibility gate in both colour modes.
 *
 *   npm run build && npm run e2e:stack -- e2e/future-reporting.spec.ts
 */
const STAGES = ['plan', 'collect', 'review', 'write', 'sign', 'publish'] as const

async function exploreDemo(page: Page, persona: RegExp) {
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
  await page.getByTestId('demo-explore-toggle').click()
  const signIn = page.waitForResponse((r) => r.url().includes('/api/auth/demo') && r.request().method() === 'POST')
  await page.getByTestId('demo-personas').getByRole('button', { name: persona }).first().click()
  expect((await signIn).status()).toBe(200)
  await expect(page).toHaveURL(/\/$/, { timeout: 20_000 })
  await page.evaluate(() => {
    const u = JSON.parse(localStorage.getItem('aeiforo_auth_user') ?? '{}') as { id?: string }
    if (u.id) localStorage.setItem(`aeiforo_tour_completed_${u.id}`, '1')
  })
}

async function expectAccessible(page: Page, where: string) {
  // Contrast is measured on the settled page, not halfway through a fade.
  await page.waitForTimeout(450)
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  const blocking = results.violations
    .filter((v) => v.impact === 'critical' || v.impact === 'serious')
    .flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.html.slice(0, 140)}`))
  expect(blocking, `${where} has accessibility violations`).toEqual([])
}

test.describe('future reporting (beta)', () => {
  test.skip(!process.env.E2E_DEMO_PASSWORD, 'Needs the seeded local stack (E2E_DEMO_PASSWORD)')

  test('a demo visitor runs the preview end to end without a single write', async ({ page }) => {
    test.setTimeout(120_000)
    // A common laptop screen: the finished run has to fit on it (asserted below).
    await page.setViewportSize({ width: 1440, height: 900 })
    await exploreDemo(page, /Data Contributor/)
    await expect(page.getByTestId('demo-banner')).toBeVisible()

    // From here on the browser may only read.
    const writes: string[] = []
    page.on('request', (r) => {
      if (r.method() !== 'GET') writes.push(`${r.method()} ${new URL(r.url()).pathname}`)
    })

    // Highlighted in the sidebar, marked Beta; also one row on the home page.
    await expect(page.locator('[data-home-future]')).toBeVisible()
    const entry = page
      .getByRole('navigation', { name: 'Navigation menu' })
      .getByRole('link', { name: /Future Reporting/ })
    await expect(entry).toContainText('Beta')
    await entry.click()
    await expect(page).toHaveURL(/\/future$/)

    const root = page.getByTestId('future-reporting')
    await expect(root).toHaveAttribute('data-run', 'idle')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your sustainability report, prepared for you.')
    await expect(page.getByTestId('future-note')).toContainText('Beta · illustrative preview, sample data')
    await expect(page.getByRole('button', { name: /HKEX ESG Code/ })).toHaveAttribute('aria-pressed', 'true')

    await page.getByLabel('What matters most this year?').fill('Cutting Scope 2 at the Northern base')
    await page.getByRole('button', { name: 'Report for me' }).click()

    const run = page.getByTestId('future-run')
    await expect(run).toHaveAttribute('data-stage', 'plan')
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Aeiforo Group')
    await expect(page.getByTestId('future-note')).toContainText('sample data')
    await expect(page.getByTestId('future-priority')).toContainText('Cutting Scope 2 at the Northern base')
    // The clock runs on its own: the second beat arrives without a click.
    await expect(run).toHaveAttribute('data-beat', '1', { timeout: 10_000 })

    // Pause holds the run where it is; Play continues.
    await page.getByRole('button', { name: 'Pause', exact: true }).click()
    const held = await run.getAttribute('data-beat')
    await page.waitForTimeout(2_500)
    await expect(run).toHaveAttribute('data-beat', held ?? '')
    await page.getByRole('button', { name: 'Play', exact: true }).click()

    for (const next of STAGES.slice(1)) {
      await page.getByRole('button', { name: 'Skip stage' }).click()
      await expect(run).toHaveAttribute('data-stage', next)
    }
    await page.getByRole('button', { name: 'Skip stage' }).click()

    await expect(root).toHaveAttribute('data-run', 'done')
    const done = page.getByTestId('future-done')
    await expect(done).toBeVisible()
    await expect(page.getByTestId('future-summary')).toContainText('Disclosures covered')
    await expect(page.getByTestId('future-summary')).toContainText('Illustrative estimate')
    await expect(page.getByTestId('future-preview')).toContainText('Aeiforo Group')
    // The delivery is complete, and the typeset report can be read page by page from the keyboard.
    const delivery = page.getByTestId('future-delivery')
    await expect(delivery.locator('li[data-state="done"]')).toHaveCount(4)
    await expect(delivery).toContainText('Aeiforo-ESG-2026.pdf')
    await expect(delivery).toContainText('Matches the signed fingerprint')
    const sheet = page.getByTestId('future-preview').locator('article')
    await page.getByRole('radiogroup', { name: 'Report pages' }).getByRole('radio', { name: 'Cover' }).focus()
    await page.keyboard.press('ArrowRight')
    await expect(sheet).toHaveAttribute('data-view', 'letter')
    await expect(sheet).toContainText('Message from the Board')
    await page.getByRole('radiogroup', { name: 'Edition' }).getByRole('radio', { name: '中文' }).click()
    await expect(sheet).toHaveAttribute('lang', 'zh-CN')
    await expect(sheet).toContainText('董事会致辞')
    // The whole finale, from the report to the call to action, is on screen at once.
    await expect(done).toBeInViewport({ ratio: 1 })
    await expect(page.getByTestId('future-preview')).toBeInViewport({ ratio: 1 })
    await expect(page.getByTestId('future-announcer')).toHaveText('The run is complete. The report is published.')
    for (const stage of STAGES)
      await expect(page.locator(`button[data-stage="${stage}"]`)).toHaveAttribute('data-status', 'done')

    // A stage can be reopened from the rail, and the run replayed.
    await page.locator('button[data-stage="write"]').click()
    await expect(run).toHaveAttribute('data-stage', 'write')
    await expect(page.getByTestId('future-draft')).toContainText('tCO₂e')
    await page.getByTestId('future-draft').getByRole('radio', { name: '中文' }).click()
    await expect(page.getByTestId('future-draft')).toContainText('温室气体排放总量')
    await page.getByRole('button', { name: 'Replay', exact: true }).click()
    await expect(run).toHaveAttribute('data-stage', 'plan')
    await page.getByRole('button', { name: 'Pause', exact: true }).click()
    await page.locator('button[data-stage="publish"]').click()
    await page.getByRole('button', { name: 'Finish' }).click()

    // The way into the real product: a contributor is sent to their own tasks.
    await expect(done.getByRole('link', { name: 'Start in Plan' })).toHaveCount(0)
    await done.getByRole('link', { name: 'Open Collect' }).click()
    await expect(page).toHaveURL(/\/my-tasks$/)

    expect(writes).toEqual([])
  })

  for (const mode of ['dark', 'light'] as const) {
    test(`setup and finished run pass the accessibility gate with reduced motion (${mode})`, async ({ page }) => {
      test.setTimeout(120_000)
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.addInitScript((m) => localStorage.setItem('aeiforo_color_mode', m), mode)
      await exploreDemo(page, /Platform Admin|Organisation Admin/)
      await page.goto('/future')
      await expect(page.locator('html')).toHaveAttribute('data-color-mode', mode)
      await expect(page.getByRole('button', { name: 'Report for me' })).toBeVisible()
      await expectAccessible(page, 'setup')

      await page.getByRole('button', { name: 'Report for me' }).click()
      const run = page.getByTestId('future-run')
      // Reduced motion: no autoplay, no Play button; each stage is shown finished.
      await expect(page.getByRole('button', { name: 'Pause', exact: true })).toHaveCount(0)
      await expect(page.getByRole('button', { name: 'Play', exact: true })).toHaveCount(0)
      for (const stage of STAGES) {
        await expect(run).toHaveAttribute('data-stage', stage)
        await expectAccessible(page, stage)
        if (stage === 'publish') {
          // The report's pages are paper in both colour modes: check their contrast too, in both editions.
          const pages = page.getByRole('radiogroup', { name: 'Report pages' })
          for (const name of ['Message', 'At a glance', 'Climate', 'Index']) {
            await pages.getByRole('radio', { name }).click()
            await expectAccessible(page, `publish, ${name}`)
          }
          await page.getByRole('radiogroup', { name: 'Edition' }).getByRole('radio', { name: '中文' }).click()
          await expectAccessible(page, 'publish, Index (Chinese edition)')
        }
        await page.getByTestId('future-next').click()
      }
      await expect(page.getByTestId('future-done')).toBeVisible()
      await expect(page.getByTestId('future-done').getByRole('link', { name: 'Start in Plan' })).toBeVisible()
      await expectAccessible(page, 'finished')
    })
  }
})
