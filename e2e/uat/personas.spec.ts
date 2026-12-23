import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { test, expect, type Browser, type Page, type Response, type TestInfo } from '@playwright/test'
import { submitPasswordSignIn } from '../support/signIn'

/**
 * User acceptance — every persona, in English and Chinese, on a production
 * build against a freshly reset local stack (`npm run build && npm run uat:stack`).
 *
 * Per persona: sign in → their home (en, then zh: no banned zh terms) → the
 * page where they do their core job → a route they must not open (403 page;
 * the operator bounced to the console; a tenant admin gets 404 for the
 * console) → sign out. No API call may answer 401/403 on the way and no page
 * may throw. Every step is screenshotted into UAT_SHOTS (default
 * test-results/uat-shots) for the sign-off record.
 *
 * Then: a new self-serve sign-up in Chinese; a public-demo visitor working
 * the calculator as the contributor, whose save is refused with the read-only
 * demo dialog (contributor submission itself runs in collection-flow, in
 * Aeiforo China); and sign out of all devices in a trial organisation (the other
 * session is refused).
 *
 * The business flows themselves (provision → set up → invite → assign →
 * collect with evidence → four-eyes review/approval → report build → freeze →
 * sign → lock → publish → public verify; trial request → operator convert;
 * read-only expiry) run right after this file in the same UAT run: see the
 * `uat-flows` project in playwright.config.ts.
 */
const PASSWORD = process.env.E2E_DEMO_PASSWORD
const SHOTS = process.env.UAT_SHOTS ?? 'test-results/uat-shots'
const ZH_BANNED = /工作区|财年|业务单元|框架包|驻留|「|」/

type Lang = 'en' | 'zh'
type SignIn = { email: string } | { cc: '+86' | '+852'; phone: string }

interface Persona {
  id: string
  who: string
  signIn: SignIn
  /** Where the sign-in lands. */
  lands: RegExp
  /** data-persona of the home, when the persona has a tenant home. */
  home?: string
  /** The page of their core job and what proves it loaded. */
  job: { path: string; ready: (page: Page) => Promise<void> }
  /**
   * A route this persona may not open: the 403 page; the operator bounced back
   * to the console; or, for tenant admins (who hold every tenant permission),
   * the platform console, which does not exist in the tenant app (404).
   */
  forbidden?: { path: string; expect: 'forbidden' | 'console' | 'not-found' }
}

const main = (page: Page) => page.locator('main')
const mainReady = async (page: Page) => {
  await expect(main(page)).toBeVisible({ timeout: 20_000 })
}

const PERSONAS: Persona[] = [
  {
    id: 'operator',
    who: 'Platform operator (Aeiforo staff)',
    signIn: { email: 'ops@aeiforo.com' },
    lands: /\/console$/,
    job: {
      path: '/console',
      ready: async (page) => {
        await expect(page.locator('[data-tenant]').first()).toBeVisible({ timeout: 20_000 })
      },
    },
    forbidden: { path: '/admin/users', expect: 'console' },
  },
  {
    id: 'org-admin',
    who: 'Organisation admin',
    signIn: { email: 'admin@aeiforo.com' },
    lands: /\/$/,
    home: 'admin',
    job: {
      path: '/admin/users',
      ready: async (page) => {
        await expect(main(page).getByRole('table').first()).toBeVisible({ timeout: 20_000 })
      },
    },
    forbidden: { path: '/console', expect: 'not-found' },
  },
  {
    id: 'gso',
    who: 'Group sustainability officer (approver)',
    signIn: { email: 'so@aeiforo.com' },
    lands: /\/$/,
    home: 'approver',
    job: { path: '/workflow/approval', ready: mainReady },
    forbidden: { path: '/admin/users', expect: 'forbidden' },
  },
  {
    id: 'report-owner',
    who: 'Report owner',
    signIn: { email: 'ro@aeiforo.com' },
    lands: /\/$/,
    home: 'report_owner',
    job: { path: '/reports', ready: mainReady },
    forbidden: { path: '/admin/users', expect: 'forbidden' },
  },
  {
    id: 'board',
    who: 'Board signatory',
    signIn: { email: 'board@aeiforo.com' },
    lands: /\/$/,
    home: 'board',
    job: { path: '/reports', ready: mainReady },
    forbidden: { path: '/admin/users', expect: 'forbidden' },
  },
  {
    id: 'subsidiary-lead',
    who: 'Subsidiary lead (reviewer)',
    signIn: { email: 'tl@aeiforo.com' },
    lands: /\/$/,
    home: 'reviewer',
    job: { path: '/workflow/review', ready: mainReady },
    forbidden: { path: '/admin/users', expect: 'forbidden' },
  },
  {
    id: 'plant-manager',
    who: 'Plant manager',
    signIn: { email: 'fm@aeiforo.com' },
    lands: /\/$/,
    job: { path: '/my-tasks', ready: mainReady },
    forbidden: { path: '/admin/users', expect: 'forbidden' },
  },
  {
    id: 'section-author',
    who: 'Section author',
    signIn: { email: 'author@aeiforo.com' },
    lands: /\/$/,
    home: 'author',
    job: { path: '/reports', ready: mainReady },
    forbidden: { path: '/admin/users', expect: 'forbidden' },
  },
  {
    id: 'contributor',
    who: 'Data contributor',
    signIn: { email: 'maya@aeiforo.com' },
    lands: /\/$/,
    home: 'contributor',
    job: { path: '/my-tasks', ready: mainReady },
    forbidden: { path: '/admin/users', expect: 'forbidden' },
  },
  {
    id: 'auditor',
    who: 'External auditor',
    signIn: { email: 'aud@aeiforo.com' },
    lands: /\/$/,
    home: 'auditor',
    job: { path: '/reports/auditor', ready: mainReady },
    forbidden: { path: '/admin/users', expect: 'forbidden' },
  },
  {
    id: 'cn-contributor-phone',
    who: 'Aeiforo China data contributor (mobile + SMS code)',
    signIn: { cc: '+86', phone: '13800000105' },
    lands: /\/$/,
    home: 'contributor',
    job: { path: '/my-tasks', ready: mainReady },
    forbidden: { path: '/admin/users', expect: 'forbidden' },
  },
  {
    id: 'trial-admin',
    who: 'Trial admin (12 days left)',
    signIn: { email: 'trial@aeiforo-labs.example' },
    lands: /\/(setup)?$/,
    job: {
      path: '/settings/workspace-access',
      ready: async (page) => {
        await expect(page.getByTestId('trial-status')).toHaveAttribute('data-state', 'trial', { timeout: 20_000 })
        await expect(page.getByTestId('trial-banner')).toContainText(/12 days left|剩余 12 天/)
        await expect(main(page)).not.toContainText(/price|pricing|upgrade|价格|定价|升级套餐/i)
      },
    },
    forbidden: { path: '/console', expect: 'not-found' },
  },
  {
    id: 'expired-trial-admin',
    who: 'Expired trial admin (read-only)',
    signIn: { email: 'expired@aeiforo-ventures.example' },
    lands: /\/(setup)?$/,
    job: {
      path: '/settings/workspace-access',
      ready: async (page) => {
        await expect(page.getByTestId('trial-status')).toHaveAttribute('data-state', 'expired', { timeout: 20_000 })
        await expect(page.getByTestId('trial-banner')).toHaveAttribute('data-state', 'expired')
        const write = await page.evaluate(async () => {
          const r = await fetch('/api/org', {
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
          return { status: r.status, code: ((await r.json()) as { code?: string }).code }
        })
        expect(write).toEqual({ status: 402, code: 'trial_expired' })
      },
    },
    forbidden: { path: '/console', expect: 'not-found' },
  },
]

async function shot(page: Page, info: TestInfo, name: string) {
  const dir = join(
    SHOTS,
    info.title
      .replace(/[^\w-]+/g, '-')
      .replace(/-+/g, '-')
      .toLowerCase(),
  )
  mkdirSync(dir, { recursive: true })
  const path = join(dir, `${name}.png`)
  await page.screenshot({ path, fullPage: true })
  await info.attach(name, { path, contentType: 'image/png' })
}

async function newPage(browser: Browser, lang: Lang): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await ctx.addInitScript((l) => {
    try {
      if (!localStorage.getItem('aeiforo_lng')) localStorage.setItem('aeiforo_lng', l)
      // The first-visit product tour would cover the page: mark it seen for whoever signs in.
      const u = JSON.parse(localStorage.getItem('aeiforo_auth_user') ?? '{}') as { id?: string }
      if (u.id) localStorage.setItem(`aeiforo_tour_completed_${u.id}`, '1')
    } catch {
      /* storage unavailable */
    }
  }, lang)
  return ctx.newPage()
}

async function setLang(page: Page, lang: Lang) {
  await page.evaluate((l) => localStorage.setItem('aeiforo_lng', l), lang)
}

/** Password sign-in; waits out the per-IP login limit (e2e/support/signIn.ts). */
async function signInPassword(page: Page, email: string) {
  await page.goto('/login')
  await submitPasswordSignIn(page, email)
}

/** Mobile + SMS code sign-in (demo code 000000 outside production), in Chinese. */
async function signInPhone(page: Page, cc: '+86' | '+852', phone: string) {
  await page.goto('/login')
  await page.getByRole('tab', { name: '手机号' }).click()
  const form = page.getByTestId('phone-sign-in')
  await form.locator('#cn-cc').selectOption(cc)
  await form.locator('#cn-phone').fill(phone)
  await form.getByRole('button', { name: /获取验证码|重新获取/ }).click()
  await expect(form.getByTestId('otp-demo-hint')).toBeVisible({ timeout: 15_000 })
  await form.locator('#cn-code').fill('000000')
  await form.getByRole('button', { name: '登录' }).click()
}

async function markTourSeen(page: Page) {
  await page.evaluate(() => {
    const u = JSON.parse(localStorage.getItem('aeiforo_auth_user') ?? '{}') as { id?: string }
    if (u.id) localStorage.setItem(`aeiforo_tour_completed_${u.id}`, '1')
  })
}

/** Collects API answers that mean "denied" and uncaught page errors while a persona works. */
function watch(page: Page) {
  const denied: string[] = []
  const errors: string[] = []
  page.on('response', (r: Response) => {
    const u = new URL(r.url())
    if (u.pathname.startsWith('/api/') && (r.status() === 401 || r.status() === 403)) {
      denied.push(`${r.status()} ${u.pathname}${u.search} (on ${new URL(page.url()).pathname})`)
    }
  })
  page.on('pageerror', (e) => errors.push(e.message))
  return { denied, errors }
}

async function signOut(page: Page) {
  const accountMenu = page.locator('aside button[aria-haspopup="menu"]')
  if (await accountMenu.count()) {
    // Tenant app: the account menu is the last menu button in the sidebar (avatar, name and role).
    await accountMenu.last().click()
    await page.getByRole('menuitem', { name: /Sign out|退出登录/ }).click()
  } else {
    // Platform console: Sign out sits in the console header.
    await page
      .getByRole('banner')
      .getByRole('button', { name: /Sign out|退出登录/ })
      .click()
  }
  await expect(page).toHaveURL(/\/login/, { timeout: 15_000 })
  // The session is gone: an app page sends the visitor back to sign-in.
  await page.goto('/')
  await expect(page).toHaveURL(/\/login/, { timeout: 15_000 })
}

test.describe('UAT · personas', () => {
  test.skip(!PASSWORD, 'Needs the seeded local stack (E2E_DEMO_PASSWORD)')
  // Independent journeys (one worker, file order): a failure never hides the rest.
  test.describe.configure({ mode: 'default' })

  for (const p of PERSONAS) {
    test(`${p.id}: ${p.who} — sign in, home (en/zh), core job, forbidden route, sign out`, async ({
      browser,
    }, info) => {
      test.setTimeout(180_000)
      const page = await newPage(browser, 'phone' in p.signIn ? 'zh' : 'en')
      const seen = watch(page)

      if ('email' in p.signIn) await signInPassword(page, p.signIn.email)
      else await signInPhone(page, p.signIn.cc, p.signIn.phone)
      await expect(page).toHaveURL(p.lands, { timeout: 20_000 })
      await markTourSeen(page)

      for (const lang of ['en', 'zh'] as const) {
        await setLang(page, lang)
        await page.goto(p.home ? '/' : new URL(page.url()).pathname)
        if (p.home) {
          await expect(page.locator('[data-persona]')).toHaveAttribute('data-persona', p.home, { timeout: 20_000 })
          await expect(page.locator('[data-home-block]').first()).toBeVisible({ timeout: 20_000 })
        } else {
          await mainReady(page)
        }
        await page.waitForLoadState('networkidle')
        if (lang === 'zh') expect((await main(page).innerText()).match(ZH_BANNED), 'banned zh term').toBeNull()
        await shot(page, info, `1-home-${lang}`)
      }

      await setLang(page, 'en')
      await page.goto(p.job.path)
      await p.job.ready(page)
      await page.waitForLoadState('networkidle')
      await shot(page, info, '2-core-job')

      if (p.forbidden) {
        await page.goto(p.forbidden.path)
        if (p.forbidden.expect === 'forbidden')
          await expect(page.getByTestId('forbidden-page')).toBeVisible({ timeout: 15_000 })
        else if (p.forbidden.expect === 'not-found')
          await expect(main(page).getByRole('heading', { level: 1, name: /Page not found|页面不存在/ })).toBeVisible({
            timeout: 15_000,
          })
        else await expect(page).toHaveURL(/\/console$/, { timeout: 15_000 })
        await shot(page, info, '3-forbidden-route')
      }

      // Denied API answers are only acceptable on the forbidden route itself.
      const unexpected = seen.denied.filter((d) => !(p.forbidden && d.endsWith(`(on ${p.forbidden.path})`)))
      expect(unexpected, unexpected.join('\n')).toEqual([])
      expect(seen.errors, seen.errors.join('\n')).toEqual([])

      await page.goto(p.job.path)
      await mainReady(page)
      await signOut(page)
      await shot(page, info, '4-signed-out')
      await page.context().close()
    })
  }

  test('new self-serve sign-up (zh): sign up → verify code → setup checklist with the trial banner', async ({
    browser,
  }, info) => {
    test.setTimeout(120_000)
    const run = Date.now().toString(36)
    const page = await newPage(browser, 'zh')
    const seen = watch(page)
    await page.goto('/login')
    await page.getByTestId('start-trial').click()
    await expect(page).toHaveURL(/\/signup$/)
    await page.locator('#signup-name').fill('陈静')
    await page.locator('#signup-email').fill(`chen.${run}@qingshan.example`)
    await page.locator('#signup-company').fill(`青山环境科技 ${run}`)
    await page.locator('#signup-password').fill('Qingshan-2026!')
    await page.getByTestId('signup-consent').check()
    await shot(page, info, '1-signup-form')
    await page.getByTestId('signup-submit').click()
    await expect(page).toHaveURL(/\/signup\/verify$/, { timeout: 20_000 })
    await page.getByTestId('code-input').fill('000000')
    await expect(page).toHaveURL(/\/setup$/, { timeout: 20_000 })
    await markTourSeen(page)
    const banner = page.getByTestId('trial-banner')
    await expect(banner).toBeVisible({ timeout: 20_000 })
    await expect(banner).toHaveAttribute('data-state', 'calm')
    expect((await main(page).innerText()).match(ZH_BANNED), 'banned zh term').toBeNull()
    await expect(main(page)).not.toContainText(/价格|定价|升级套餐/)
    await page.waitForLoadState('networkidle')
    await shot(page, info, '2-setup-checklist')
    expect(seen.denied, seen.denied.join('\n')).toEqual([])
    expect(seen.errors, seen.errors.join('\n')).toEqual([])
    await page.context().close()
  })

  test('public demo: a visitor works the calculator as the contributor and is offered a trial instead of saving', async ({
    browser,
  }, info) => {
    test.setTimeout(120_000)
    const page = await newPage(browser, 'en')
    const seen = watch(page)
    // The demo button: one click, no password (README §7.10).
    await page.goto('/login')
    await page.getByTestId('demo-explore-toggle').click()
    await page
      .getByTestId('demo-personas')
      .getByRole('button', { name: /Data Contributor/ })
      .first()
      .click()
    await expect(page).toHaveURL(/\/$/, { timeout: 20_000 })
    await markTourSeen(page)
    await expect(page.getByTestId('demo-banner')).toContainText('Demo workspace — read-only.')
    await shot(page, info, '1-demo-home')

    const token = await page.evaluate(() => localStorage.getItem('aeiforo_token') ?? '')
    const auth = { authorization: `Bearer ${token}` }
    type Row = { id: string; question_id: string; gri_code: string; status: string }
    const mine = (await (await page.request.get('/api/org?view=my-assignments', { headers: auth })).json()) as Row[]
    // The seeded Scope 1 item (GRI 305-1, Manual or Calculator), not started.
    const item = mine.find((a) => a.gri_code.startsWith('305-1') && a.status === 'not_started')
    expect(item, 'an open GRI 305-1 item for the demo contributor').toBeTruthy()

    await page.goto(`/data/entry/${item!.question_id}?assignment=${item!.id}`)
    await markTourSeen(page)
    const dialog = page.getByRole('dialog')
    const keepExploring = async () => {
      await expect(dialog).toContainText('This is a read-only demo', { timeout: 10_000 })
      await page.getByTestId('demo-keep-exploring').click()
      await expect(dialog).toBeHidden()
    }
    await main(page).getByRole('radio', { name: 'Calculator' }).click()
    await main(page)
      .getByLabel(/Fuel type/)
      .selectOption('natural-gas')
    const refused = page.waitForResponse((r) => r.status() === 403 && r.url().includes('/api/'))
    const activity = main(page).getByLabel(/Activity data/)
    await activity.fill('100') // TJ
    await activity.blur()
    // 100 TJ × 56,100 kg CO2e/TJ (IPCC 2006, natural gas) × GWP 1 = 5,610 t CO2e
    await expect(main(page).getByText('5,610').first()).toBeVisible({ timeout: 10_000 })
    // Saving the figure is refused: a read-only demo, with the way to a trial.
    expect(((await (await refused).json()) as { code: string }).code).toBe('demo_read_only')
    await shot(page, info, '2-read-only-dialog')
    await keepExploring()

    // Nothing was saved in the shared organisation.
    const after = (await (await page.request.get('/api/org?view=my-assignments', { headers: auth })).json()) as Row[]
    expect(after.find((a) => a.id === item!.id)?.status).toBe('not_started')
    // Every refusal on the way was the demo's own 403, and nothing threw.
    const other = seen.denied.filter((d) => !d.startsWith('403 '))
    expect(other, other.join('\n')).toEqual([])
    expect(seen.errors, seen.errors.join('\n')).toEqual([])

    await page.getByTestId('demo-banner-cta').click()
    await expect(page).toHaveURL(/\/signup$/, { timeout: 15_000 })
    await shot(page, info, '3-signup-from-demo')
    await page.context().close()
  })

  test('sign out of all devices ends the other sessions too', async ({ browser }, info) => {
    test.setTimeout(120_000)
    const a = await newPage(browser, 'en')
    // A writable organisation: the public demo refuses sign out of all devices (README §7.10).
    await signInPassword(a, 'trial@aeiforo-labs.example')
    await expect(a).toHaveURL(/\/$/, { timeout: 20_000 })
    await markTourSeen(a)
    const other = await newPage(browser, 'en')
    await signInPassword(other, 'trial@aeiforo-labs.example')
    await expect(other).toHaveURL(/\/$/, { timeout: 20_000 })
    const otherToken = await other.evaluate(() => localStorage.getItem('aeiforo_token'))

    await a.goto('/settings?tab=security')
    await a.getByTestId('sign-out-everywhere-submit').click()
    await shot(a, info, '1-confirm')
    await a.getByRole('alertdialog').getByRole('button', { name: 'Sign out of all devices' }).click()
    await expect(a).toHaveURL(/\/login\?signedOut=all/, { timeout: 15_000 })
    await expect(a.getByRole('status')).toContainText("You've been signed out on all devices.")
    await shot(a, info, '2-signed-out-everywhere')

    const me = await other.request.get('/api/auth/me', { headers: { authorization: `Bearer ${otherToken}` } })
    expect(me.status()).toBe(401)
    await other.goto('/my-tasks')
    await expect(other).toHaveURL(/\/login/, { timeout: 15_000 })
    await shot(other, info, '3-other-device-back-at-sign-in')
    await a.context().close()
    await other.context().close()
  })
})
