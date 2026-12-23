import { test, expect, type Page } from '@playwright/test'
import { submitPasswordSignIn } from './support/signIn'

/**
 * Persona homes (M7) on the seeded local stack. Every demo persona of both
 * demo orgs signs in, lands on `/`, sees ITS home in English and Chinese, and
 * every link on the home opens a page without an access-denied response
 * (no 403 from the API, no 404 page). The Aeiforo China users sign in with their mobile
 * number + SMS code (demo code 000000), which also covers the phone tab.
 *
 *   npm run db:reset:local && npm run dev:all
 *   E2E_BASE_URL=http://localhost:5173 E2E_DEMO_PASSWORD=demo2026 npx playwright test homes
 */
interface Persona {
  who: string
  /** Password sign-in by email, or phone + SMS code. */
  login: { email: string } | { cc: '+86' | '+852'; phone: string }
  persona: string
  en: string
  zh: string
}

const PERSONAS: Persona[] = [
  {
    who: 'tenant admin',
    login: { email: 'admin@aeiforo.com' },
    persona: 'admin',
    en: 'Organisation setup and access',
    zh: '组织开通与成员权限',
  },
  {
    who: 'approver',
    login: { email: 'so@aeiforo.com' },
    persona: 'approver',
    en: 'Awaiting my approval',
    zh: '待我审批',
  },
  {
    who: 'report owner',
    login: { email: 'ro@aeiforo.com' },
    persona: 'report_owner',
    en: 'Reporting cycle',
    zh: '报告编制进度',
  },
  {
    who: 'reviewer',
    login: { email: 'tl@aeiforo.com' },
    persona: 'reviewer',
    en: 'Awaiting my review',
    zh: '待我审核',
  },
  { who: 'contributor', login: { email: 'maya@aeiforo.com' }, persona: 'contributor', en: 'My to-dos', zh: '我的待办' },
  {
    who: 'section author',
    login: { email: 'author@aeiforo.com' },
    persona: 'author',
    en: 'My chapters',
    zh: '我的章节',
  },
  {
    who: 'board signatory',
    login: { email: 'board@aeiforo.com' },
    persona: 'board',
    en: 'Awaiting my signature',
    zh: '待我签批',
  },
  {
    who: 'external auditor',
    login: { email: 'aud@aeiforo.com' },
    persona: 'auditor',
    en: 'Assurance review',
    zh: '鉴证查阅',
  },
  {
    who: 'Aeiforo China tenant admin',
    login: { cc: '+86', phone: '13800000100' },
    persona: 'admin',
    en: 'Organisation setup and access',
    zh: '组织开通与成员权限',
  },
  {
    who: 'Aeiforo China approver',
    login: { cc: '+86', phone: '13800000101' },
    persona: 'approver',
    en: 'Awaiting my approval',
    zh: '待我审批',
  },
  {
    who: 'Aeiforo China report owner',
    login: { cc: '+86', phone: '13800000120' },
    persona: 'report_owner',
    en: 'Reporting cycle',
    zh: '报告编制进度',
  },
  {
    who: 'Aeiforo China reviewer',
    login: { cc: '+86', phone: '13800000102' },
    persona: 'reviewer',
    en: 'Awaiting my review',
    zh: '待我审核',
  },
  {
    who: 'Aeiforo China contributor',
    login: { cc: '+86', phone: '13800000105' },
    persona: 'contributor',
    en: 'My to-dos',
    zh: '我的待办',
  },
  {
    who: 'Aeiforo China section author',
    login: { cc: '+86', phone: '13800000122' },
    persona: 'author',
    en: 'My chapters',
    zh: '我的章节',
  },
  {
    who: 'Aeiforo China board signatory (HK)',
    login: { cc: '+852', phone: '51230202' },
    persona: 'board',
    en: 'Awaiting my signature',
    zh: '待我签批',
  },
  {
    who: 'Aeiforo China auditor',
    login: { cc: '+86', phone: '13800000110' },
    persona: 'auditor',
    en: 'Assurance review',
    zh: '鉴证查阅',
  },
]

// zh copy that must never reach a Chinese screen (05-china §4 / README §9).
const ZH_BANNED = /工作区|财年|业务单元|框架包|驻留|「|」/

/** Choose the UI language for this origin (persists like the user's own choice). */
async function setLang(page: Page, lang: 'en' | 'zh') {
  if (!page.url().startsWith('http')) await page.goto('/login')
  await page.evaluate((l) => localStorage.setItem('aeiforo_lng', l), lang)
}

async function signInPassword(page: Page, email: string) {
  await setLang(page, 'en')
  await page.goto('/login')
  await expect(page.locator('#email')).toBeVisible()
  await submitPasswordSignIn(page, email)
}

async function signInPhone(page: Page, cc: '+86' | '+852', phone: string) {
  await setLang(page, 'zh')
  await page.goto('/login')
  await page.getByRole('tab', { name: '手机号' }).click()
  const form = page.getByTestId('phone-sign-in')
  await form.locator('#cn-cc').selectOption(cc)
  await form.locator('#cn-phone').fill(phone)
  await form.getByRole('button', { name: /获取验证码|重新获取/ }).click()
  await expect(form.getByTestId('otp-demo-hint')).toBeVisible({ timeout: 15_000 })
  // The resend button now counts down (60 s).
  await expect(form.getByRole('button', { name: /秒后重新获取/ })).toBeDisabled()
  await form.locator('#cn-code').fill('000000')
  await form.getByRole('button', { name: '登录' }).click()
}

/** Visit every in-app link on the home; none may hit a 403 or the 404 page. */
async function checkHomeLinks(page: Page) {
  const hrefs = await page
    .locator('main a[href^="/"]')
    .evaluateAll((els) => [...new Set(els.map((e) => e.getAttribute('href')!))])
  const denied: string[] = []
  for (const href of hrefs) {
    const seen: string[] = []
    const onResponse = (r: import('@playwright/test').Response) => {
      if (r.url().includes('/api/') && (r.status() === 403 || r.status() === 401))
        seen.push(`${r.status()} ${new URL(r.url()).pathname}${new URL(r.url()).search}`)
    }
    page.on('response', onResponse)
    await page.goto(href)
    await page.waitForLoadState('networkidle')
    page.off('response', onResponse)
    await expect(page.getByText(/page not found|页面不存在/i), `${href} is a 404`).toHaveCount(0)
    for (const s of seen) denied.push(`${href} → ${s}`)
  }
  expect(denied, denied.join('\n')).toEqual([])
  return hrefs
}

test.describe('persona homes', () => {
  test.skip(!process.env.E2E_DEMO_PASSWORD, 'No demo password — needs the seeded local stack')
  // Run with --workers=1: sign-in is rate-limited per IP (the helper waits out a 429).

  for (const p of PERSONAS) {
    test(`${p.who} lands on their home in en and zh with no access-denied links`, async ({ page }) => {
      test.setTimeout(240_000)
      const errors: string[] = []
      page.on('pageerror', (e) => errors.push(e.message))

      if ('email' in p.login) await signInPassword(page, p.login.email)
      else await signInPhone(page, p.login.cc, p.login.phone)
      await expect(page).toHaveURL(/\/$/, { timeout: 20_000 })

      for (const lang of ['en', 'zh'] as const) {
        await setLang(page, lang)
        await page.goto('/')
        await expect(page.locator('[data-persona]')).toHaveAttribute('data-persona', p.persona)
        await expect(page.getByTestId('home-persona-title')).toHaveText(lang === 'en' ? p.en : p.zh, {
          timeout: 15_000,
        })
        // The payload loaded (not the skeleton): the lead (next action or the
        // executive numbers) is on screen, and no block shows an error.
        await expect(page.locator('[data-home-block]').first()).toBeVisible({ timeout: 15_000 })
        await expect(page.locator('[data-home-block="next"]')).toBeVisible()
        if (lang === 'zh') {
          const text = await page.locator('main').innerText()
          expect(text.match(ZH_BANNED), 'banned zh term on the home').toBeNull()
        }
      }
      await page.evaluate(() => localStorage.setItem('aeiforo_lng', 'en'))
      await page.goto('/')
      await expect(page.getByTestId('home-persona-title')).toHaveText(p.en)
      await checkHomeLinks(page)
      expect(errors, errors.join('\n')).toEqual([])
    })
  }

  test('platform operator lands on the platform console; the home API gives tenant counts only', async ({ page }) => {
    await signInPassword(page, 'ops@aeiforo.com')
    // Nexus staff get the console as their home (E1); tenant homes are not theirs.
    await expect(page).toHaveURL(/\/console/, { timeout: 20_000 })
    await page.goto('/')
    await expect(page).toHaveURL(/\/console/)
    const token = await page.evaluate(() => localStorage.getItem('aeiforo_token'))
    const r = await page.request.get('/api/dashboard/home', { headers: { authorization: `Bearer ${token}` } })
    expect(r.status()).toBe(200)
    const body = await r.json()
    expect(body.persona).toBe('operator')
    expect(body.operator.tenants.total).toBeGreaterThanOrEqual(2)
    expect(body.mine).toBeUndefined()
    expect(body.summary).toBeUndefined()
  })

  test('report owner home shows the exchange deadline, both heat-maps and 催办', async ({ page }) => {
    await signInPassword(page, 'ro@aeiforo.com')
    await expect(page).toHaveURL(/\/$/, { timeout: 20_000 })
    await expect(page.locator('[data-deadline="exchange"]')).toContainText('2027')
    await expect(page.locator('[data-heatmap="heat-framework"]')).toBeVisible()
    await expect(page.locator('[data-heatmap="heat-entity"]')).toBeVisible()
    await expect(page.locator('[data-home-block="home-overdue"]')).toBeVisible()
  })
})
