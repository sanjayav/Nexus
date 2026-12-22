import { defineConfig, type PlaywrightTestConfig } from '@playwright/test'

// Three ways to point the suite at an app:
//   E2E_BASE_URL=<url>  an already running stack (for example `npm run dev:all` → http://localhost:5173)
//   E2E_STACK=1         Playwright starts the local API (scripts/dev-api.ts) and `vite preview` of dist/ itself.
//                       Needs DATABASE_URL (migrated + seeded: `npm run db:reset:local`) and a prior `npm run build`.
//                       CI and `npm run check:full` use this.
//   E2E_LOCAL=1         Playwright starts the Vite dev server only (UI-only specs).
// Live specs skip unless E2E_DEMO_PASSWORD is set. Run with --workers=1: sign-in is rate-limited per IP.
//
// UAT=1 (npm run uat:stack) runs the user-acceptance journeys instead: e2e/uat/ (every persona, en + zh)
// first, on the freshly reset database, then the end-to-end business flows (onboarding, collection,
// report lifecycle, self-serve trial, route guard). Every step is screenshotted and the results are
// written as JSON to UAT_REPORT (default test-results/uat.json).
const CI = !!process.env.CI
const UAT = process.env.UAT === '1'
const UAT_FLOWS = ['onboarding-flow', 'collection-flow', 'report-lifecycle', 'self-serve-trial', 'route-guard'].map(
  (f) => `**/${f}.spec.ts`,
)
const STACK = process.env.E2E_STACK === '1'
const API_PORT = Number(process.env.API_PORT ?? 3000)
const PREVIEW_PORT = Number(process.env.E2E_PORT ?? 4173)

const baseURL = process.env.E2E_BASE_URL ?? (STACK ? `http://localhost:${PREVIEW_PORT}` : 'http://localhost:5173')

function webServer(): PlaywrightTestConfig['webServer'] {
  if (STACK) {
    return [
      {
        command: 'npm run dev:api',
        // /api/health answers 503 until the database is reachable, so a missing database fails here, not in a spec.
        url: `http://localhost:${API_PORT}/api/health`,
        env: { API_PORT: String(API_PORT) },
        reuseExistingServer: !CI,
        timeout: 120_000,
      },
      {
        command: `npx vite preview --port ${PREVIEW_PORT} --strictPort`,
        url: baseURL,
        // vite.config.ts proxies /api to VERCEL_API_URL, and `vite preview` reuses that proxy.
        env: { VERCEL_API_URL: `http://localhost:${API_PORT}` },
        reuseExistingServer: !CI,
        timeout: 60_000,
      },
    ]
  }
  if (process.env.E2E_LOCAL === '1') {
    return { command: 'npm run dev', url: 'http://localhost:5173', reuseExistingServer: !CI, timeout: 60_000 }
  }
  return undefined
}

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  reporter: UAT
    ? [['list'], ['json', { outputFile: process.env.UAT_REPORT ?? 'test-results/uat.json' }]]
    : CI
      ? [['github'], ['list'], ['html', { open: 'never' }]]
      : 'list',
  use: {
    baseURL,
    trace: CI ? 'retain-on-failure' : 'on-first-retry',
    screenshot: UAT ? 'on' : 'only-on-failure',
    video: 'retain-on-failure',
  },
  // PW_CHANNEL=chrome runs the installed Google Chrome instead of Playwright's bundled Chromium.
  projects: UAT
    ? [
        {
          name: 'uat-personas',
          testMatch: 'uat/**/*.spec.ts',
          use: { browserName: 'chromium', channel: process.env.PW_CHANNEL || undefined },
        },
        {
          name: 'uat-flows',
          testMatch: UAT_FLOWS,
          dependencies: ['uat-personas'],
          use: { browserName: 'chromium', channel: process.env.PW_CHANNEL || undefined },
        },
      ]
    : [
        {
          name: 'chromium',
          testIgnore: 'uat/**',
          use: { browserName: 'chromium', channel: process.env.PW_CHANNEL || undefined },
        },
      ],
  webServer: webServer(),
})
