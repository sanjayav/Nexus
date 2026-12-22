import { test, expect, type Browser, type Page } from '@playwright/test'
import { submitPasswordSignIn } from './support/signIn'
import { usccCheckChar } from '../shared/org/identifiers'

/**
 * Tenancy & onboarding, end to end, on the seeded local stack:
 *
 *   1. the platform operator provisions a China-market tenant in the console;
 *   2. the first admin accepts the invitation in a fresh browser context and
 *      lands on the setup checklist;
 *   3. the admin completes every step (profile with 统一社会信用代码, structure
 *      集团 → 二级单位 → 基地, period + frameworks, roles, invite, assign) and
 *      starts data collection;
 *   4. the invited contributor accepts in another fresh context and sees only
 *      the items of their own site.
 *
 *   npm run db:reset:local && npm run dev:all
 *   E2E_BASE_URL=http://localhost:5173 E2E_DEMO_PASSWORD=demo2026 npx playwright test onboarding-flow
 */
const RUN = Date.now().toString(36)
const DIGITS = '0123456789'
const rand = (n: number) => Array.from({ length: n }, () => DIGITS[Math.floor(Math.random() * 10)]).join('')
const USCC = (() => {
  const b = `91320500MA${rand(7)}`
  return b + usccCheckChar(b)
})()
const TENANT = `Huaxin New Energy ${RUN}`
const ADMIN = { name: '周敏', email: `admin.${RUN}@huaxin.example` }
const CONTRIB = { name: '刘洋', email: `liu.${RUN}@huaxin.example` }
const PASSWORD = 'Onboard-2026!'

async function freshPage(browser: Browser, lang: 'en' | 'zh'): Promise<Page> {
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

async function acceptInvite(page: Page, url: string, name: string) {
  await page.goto(url)
  await expect(page.locator('#invite-password')).toBeVisible({ timeout: 20_000 })
  await page.locator('#invite-name').fill(name)
  await page.locator('#invite-password').fill(PASSWORD)
  await page.locator('#invite-confirm').fill(PASSWORD)
  await page.locator('#invite-consent').check()
  await page.getByTestId('invite-accept').click()
}

test.describe('tenant onboarding flow', () => {
  test.skip(!process.env.E2E_DEMO_PASSWORD, 'Needs the seeded local stack (E2E_DEMO_PASSWORD)')
  test.describe.configure({ mode: 'serial' })

  test('operator provisions → admin sets up → contributor sees only their scope', async ({ browser }) => {
    test.setTimeout(240_000)

    // ── 1. Platform operator provisions a cn tenant ─────────────────────
    const op = await freshPage(browser, 'en')
    await op.goto('/login')
    await submitPasswordSignIn(op, 'ops@aeiforo.com')
    await expect(op).toHaveURL(/\/console$/, { timeout: 20_000 })
    await expect(op.getByRole('heading', { name: 'Tenants' })).toBeVisible()
    // Operators get the console only: tenant pages bounce back.
    await op.goto('/admin/users')
    await expect(op).toHaveURL(/\/console$/)

    await op.getByTestId('console-new-tenant').click()
    const sheet = op.getByRole('dialog')
    await expect(sheet.getByText('China (A / H shares)')).toBeVisible()
    await sheet.getByLabel('Organisation name').fill(TENANT)
    await sheet.getByLabel('Chinese name').fill(`华新新能源${RUN}`)
    await sheet.getByLabel('Chinese legal name').fill(`华新新能源股份有限公司${RUN}`)
    await sheet.getByLabel('Unified social credit code (optional)').fill(USCC)
    await sheet.getByLabel('Plan').selectOption('enterprise')
    await sheet.getByLabel('Name', { exact: true }).fill(ADMIN.name)
    await sheet.getByLabel('Email', { exact: true }).fill(ADMIN.email)
    await sheet.getByTestId('provision-submit').click()
    await expect(sheet.getByTestId('provision-done')).toBeVisible({ timeout: 20_000 })
    const adminUrl = await sheet.getByTestId('provision-invite-url').inputValue()
    expect(adminUrl).toMatch(/\/register\?token=[a-f0-9]{64}$/)
    await sheet.getByRole('button', { name: 'Done' }).click()
    await expect(op.locator(`[data-tenant="${TENANT}"]`)).toBeVisible()

    // ── 2. First admin accepts in a fresh context ───────────────────────
    const admin = await freshPage(browser, 'zh')
    await acceptInvite(admin, adminUrl.replace(/^https?:\/\/[^/]+/, ''), ADMIN.name)
    await expect(admin).toHaveURL(/\/setup/, { timeout: 20_000 })
    await expect(admin.getByRole('heading', { name: '组织开通', level: 1 })).toBeVisible()
    await expect(admin.getByTestId('setup-progress')).toHaveText('已完成 0 / 7')

    // Step 1 — 组织信息 (credit code pre-filled from provisioning; check digit validated)
    await expect(admin.getByRole('heading', { name: '组织信息', level: 2 })).toBeVisible()
    const uscc = admin.getByLabel('统一社会信用代码', { exact: true })
    await expect(uscc).toHaveValue(USCC)
    await uscc.fill(USCC.slice(0, 17) + (USCC[17] === '0' ? '1' : '0'))
    await admin.getByLabel('企业全称（与营业执照一致）').fill(`Huaxin New Energy Co., Ltd. ${RUN}`)
    await admin.getByText('运营控制权法').click()
    await admin.getByTestId('setup-save-profile').click()
    await expect(admin.getByText('统一社会信用代码校验位不正确，请核对营业执照。')).toBeVisible()
    await uscc.fill(USCC)
    await admin.getByTestId('setup-save-profile').click()

    // Step 2 — 组织架构: 集团 → 二级单位 → 基地
    await expect(admin).toHaveURL(/step=entities/, { timeout: 15_000 })
    await admin.getByRole('button', { name: '新增二级单位' }).click()
    await admin.getByLabel('单位名称').fill('华新光伏')
    await admin.getByLabel('持股比例（%）').fill('100')
    await admin.getByRole('button', { name: '保存', exact: true }).click()
    await expect(admin.getByText('华新光伏', { exact: true })).toBeVisible()
    await admin.getByRole('button', { name: '新增基地' }).click()
    await admin.getByLabel('基地名称').fill('盐城基地')
    await admin.getByRole('button', { name: '保存', exact: true }).click()
    await expect(admin.getByText('盐城基地', { exact: true })).toBeVisible()
    await admin.getByTestId('setup-entities-next').click()

    // Step 3 — 报告期与披露框架
    await expect(admin).toHaveURL(/step=period/)
    await admin.getByRole('group', { name: '披露框架' }).getByRole('checkbox').first().check()
    await admin.getByTestId('setup-save-period').click()

    // Step 4 — 角色与权限
    await expect(admin).toHaveURL(/step=roles/, { timeout: 15_000 })
    await expect(admin.getByText('四眼原则')).toBeVisible()
    await admin.getByTestId('setup-confirm-roles').click()

    // Step 5 — 邀请成员: a data contributor scoped to 盐城基地
    await expect(admin).toHaveURL(/step=invite/, { timeout: 15_000 })
    await admin.getByLabel('第 1 行姓名').fill(CONTRIB.name)
    await admin.getByLabel('第 1 行邮箱').fill(CONTRIB.email)
    await admin.getByLabel('第 1 行角色').selectOption({ label: '数据填报人' })
    const scope = admin.getByLabel('第 1 行负责范围')
    const site = await scope.locator('option', { hasText: '盐城基地' }).getAttribute('value')
    await scope.selectOption(site!)
    await admin.getByTestId('invite-send').click()
    const linkBox = admin.locator(`[data-invite-email="${CONTRIB.email}"]`)
    await expect(linkBox).toBeVisible({ timeout: 15_000 })
    const contribUrl = await linkBox.inputValue()
    await expect(admin.locator(`[data-invitation="${CONTRIB.email}"]`).getByText('待接受')).toBeVisible()
    await admin.getByTestId('setup-invite-next').click()

    // Step 6 — 分配职责: the contributor's site gets 反商业贿赂; the admin keeps 反不正当竞争 at the unit
    await expect(admin).toHaveURL(/step=assign/)
    const assign = async (topic: string, unit: string, person: string) => {
      await admin.getByPlaceholder('搜索议题').fill(topic)
      await admin.getByRole('checkbox', { name: new RegExp(topic) }).check()
      const u = admin.locator('#assign-unit')
      await u.selectOption((await u.locator('option', { hasText: unit }).getAttribute('value'))!)
      const p = admin.locator('#assign-person')
      await p.selectOption((await p.locator('option', { hasText: person }).getAttribute('value'))!)
      await admin.getByTestId('setup-assign').click()
      await expect(admin.getByText(new RegExp(`分配给${person}`)).first()).toBeVisible({ timeout: 15_000 })
    }
    await assign('反商业贿赂及反贪污', '盐城基地', CONTRIB.name)
    await assign('反不正当竞争', '华新光伏', ADMIN.name)
    await expect(admin.getByTestId('setup-assign-next')).toBeEnabled({ timeout: 15_000 })
    await admin.getByTestId('setup-assign-next').click()

    // Step 7 — 启动填报 (kickoff gate)
    await expect(admin).toHaveURL(/step=kickoff/)
    await admin.getByTestId('setup-kickoff').click()
    await admin.getByRole('dialog').getByRole('button', { name: '启动填报' }).click()
    await expect(admin.getByTestId('setup-complete')).toBeVisible({ timeout: 20_000 })
    await expect(admin.getByTestId('setup-progress')).toHaveText('已完成 7 / 7')

    // ── 3. The contributor accepts and sees only their own scope ────────
    const contrib = await freshPage(browser, 'zh')
    await acceptInvite(contrib, contribUrl.replace(/^https?:\/\/[^/]+/, ''), CONTRIB.name)
    await expect(contrib).not.toHaveURL(/\/register/, { timeout: 20_000 })
    const session = await contrib.evaluate(() => JSON.parse(localStorage.getItem('aeiforo_auth_user') ?? '{}'))
    expect(session.scope).toMatchObject({ orgWide: false, entities: [{ name: '盐城基地', type: 'plant' }] })
    expect(session.permissions).not.toContain('admin.users')

    const mine = await contrib.evaluate(async () => {
      const r = await fetch('/api/org?view=my-assignments', {
        headers: { Authorization: `Bearer ${localStorage.getItem('aeiforo_token')}` },
      })
      return { status: r.status, rows: (await r.json()) as Array<{ gri_code: string; assignee_email: string }> }
    })
    expect(mine.status).toBe(200)
    expect(mine.rows.length).toBeGreaterThan(0)
    expect(mine.rows.every((a) => a.gri_code.startsWith('CNSSE-ABC') && a.assignee_email === CONTRIB.email)).toBe(true)

    await contrib.goto('/my-tasks')
    await expect(contrib.getByText('反商业贿赂及反贪污制度体系').first()).toBeVisible({ timeout: 20_000 })
    await expect(contrib.getByText(/不正当竞争/)).toHaveCount(0)
    // Setup and administration stay closed to the contributor.
    const denied = await contrib.evaluate(
      async () =>
        (
          await fetch('/api/setup-checklist', {
            headers: { Authorization: `Bearer ${localStorage.getItem('aeiforo_token')}` },
          })
        ).status,
    )
    expect(denied).toBe(403)

    // ── 4. The console reflects the tenant's progress ───────────────────
    await op.reload()
    await expect(op.locator(`[data-tenant="${TENANT}"]`).getByText('7/7')).toBeVisible({ timeout: 15_000 })
  })
})
