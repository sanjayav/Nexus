import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

const PUBLIC_PAGES = ['/login', '/forgot-password']

/**
 * Dark is the default colour mode (no stored choice, whatever the system
 * prefers); light is what a visitor gets after choosing it. Both must pass.
 */
const MODES = [
  { mode: 'dark', stored: null },
  { mode: 'light', stored: 'light' },
] as const

for (const path of PUBLIC_PAGES) {
  for (const { mode, stored } of MODES) {
    test(`${path} has no critical/serious a11y violations (${mode})`, async ({ page }) => {
      // Entrance animations fade text in; measure contrast on the settled page.
      // The system preference is set against the mode under test: it must not matter.
      await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: mode === 'dark' ? 'light' : 'dark' })
      if (stored) await page.addInitScript((v) => localStorage.setItem('aeiforo_color_mode', v), stored)
      await page.goto(path)
      await page.waitForLoadState('networkidle')
      await expect(page.locator('html')).toHaveAttribute('data-color-mode', mode)
      const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
      const blocking = results.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious')
      if (blocking.length > 0) {
        console.log(
          JSON.stringify(
            blocking.map((v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.length })),
            null,
            2,
          ),
        )
      }
      expect(blocking, blocking.map((v) => `${v.id} (${v.impact})`).join(', ')).toEqual([])
    })
  }
}
