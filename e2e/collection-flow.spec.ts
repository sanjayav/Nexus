import { test, expect, type APIRequestContext, type Browser, type Page } from '@playwright/test'
import { apiSignIn, submitPasswordSignIn } from './support/signIn'

/**
 * One collection pipeline, end to end, in the Aeiforo demo org:
 *   contributor (林晓彤, 肇庆基地) sees and submits only her own item →
 *   the reviewer of that entity (吴敏, Aeiforo 储能) returns it with a note →
 *   she resubmits → 吴敏 passes review → the group approver (王静) approves.
 *   A sibling subsidiary's reviewer (李明轩, Aeiforo 新材料) never sees it.
 *
 * The item is created fresh by the tenant admin, so the spec can be re-run.
 * Needs the seeded local stack (npm run db:reset:local, dev-api + vite):
 *   E2E_DEMO_PASSWORD=demo2026 E2E_BASE_URL=http://localhost:5202 npx playwright test collection-flow
 */
const PASSWORD = process.env.E2E_DEMO_PASSWORD
const DOMAIN = 'aeiforo-cn.example'
const who = {
  admin: `zhou.zhenhua@${DOMAIN}`,
  contributor: `lin.xiaotong@${DOMAIN}`,
  reviewer: `wu.min@${DOMAIN}`,
  otherReviewer: `li.mingxuan@${DOMAIN}`,
  approver: `wang.jing@${DOMAIN}`,
}
const BASE_ZQ = '00000000-0000-0000-0000-0000000ce022'
const WU = '00000000-0000-0000-0000-0000000c0103'
const WANG = '00000000-0000-0000-0000-0000000c0101'
const LIN = '00000000-0000-0000-0000-0000000c0108'

async function apiToken(request: APIRequestContext, email: string): Promise<string> {
  return apiSignIn(request, email)
}

async function assignment(request: APIRequestContext, token: string, id: string) {
  const r = await request.get('/api/org?view=assignments', { headers: { authorization: `Bearer ${token}` } })
  const rows = (await r.json()) as Array<{
    id: string
    status: string
    comment: string | null
    approval_id: string | null
    approval_hash: string | null
  }>
  return rows.find((a) => a.id === id) ?? null
}

/** One form sign-in per persona (login is rate-limited); later visits reuse the stored session in a fresh context. */
const sessions = new Map<string, { token: string; user: string }>()
async function asUser(browser: Browser, email: string): Promise<{ page: Page; token: string }> {
  const context = await browser.newContext()
  const page = await context.newPage()
  const saved = sessions.get(email)
  await page.addInitScript((s) => {
    try {
      localStorage.setItem('aeiforo_lng', 'en')
      if (s) {
        localStorage.setItem('aeiforo_token', s.token)
        localStorage.setItem('aeiforo_auth_user', s.user)
      }
    } catch {
      /* ignore */
    }
  }, saved ?? null)
  if (saved) return { page, token: saved.token }
  await page.goto('/login')
  await submitPasswordSignIn(page, email)
  await expect(page).not.toHaveURL(/\/login/, { timeout: 20_000 })
  const token = await page.evaluate(() => localStorage.getItem('aeiforo_token'))
  const user = await page.evaluate(() => localStorage.getItem('aeiforo_auth_user'))
  expect(token && user, `session for ${email}`).toBeTruthy()
  sessions.set(email, { token: token!, user: user! })
  return { page, token: token! }
}

async function openQueueItem(page: Page, path: string, code: string) {
  // The queue shows the active framework; this item is GRI, so widen to every framework.
  await page.goto(`${path}?scope=all`)
  const row = page
    .locator('nav')
    .getByRole('button', { name: new RegExp(code.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) })
    .first()
  await expect(row).toBeVisible({ timeout: 15_000 })
  await row.click()
  return row
}

test.describe('collection flow (one pipeline)', () => {
  test.skip(!PASSWORD, 'No demo password — needs the seeded local stack')
  test.describe.configure({ mode: 'serial' })
  test.setTimeout(180_000)

  let assignmentId = ''
  let questionId = ''
  let code = ''
  const note = 'Attach the Q3 safety log (安全台账) for the Zhaoqing base.'

  test.beforeAll(async ({ request }) => {
    const admin = await apiToken(request, who.admin)
    const auth = { authorization: `Bearer ${admin}` }
    const tree = (await (
      await request.get('/api/workflow?view=tree&framework_id=gri', { headers: auth })
    ).json()) as Array<{ id: string; gri_code: string; line_item: string; unit: string | null }>
    const existing = (await (await request.get('/api/org?view=assignments', { headers: auth })).json()) as Array<{
      question_id: string
      entity_id: string
      assignee_email: string
    }>
    const taken = new Set(
      existing.filter((a) => a.entity_id === BASE_ZQ && a.assignee_email === who.contributor).map((a) => a.question_id),
    )
    const item = tree.find((i) => i.unit && !taken.has(i.id) && /^30[2-6]-/.test(i.gri_code) && i.gri_code !== '302-1')
    expect(item, 'a free numeric GRI item').toBeTruthy()
    const created = await request.post('/api/org', {
      headers: auth,
      data: {
        action: 'add-assignment',
        framework_id: 'gri',
        question_id: item!.id,
        gri_code: item!.gri_code,
        line_item: item!.line_item,
        unit: item!.unit,
        entity_id: BASE_ZQ,
        assignee_email: who.contributor,
        assignee_name: '林晓彤',
        assignee_user_id: LIN,
        reviewer_user_id: WU,
        approver_user_id: WANG,
        owning_department: '安全环保部',
      },
    })
    expect(created.status(), await created.text()).toBe(201)
    const body = await created.json()
    assignmentId = body.id
    questionId = item!.id
    code = item!.gri_code
  })

  test('contributor sees only her own items and submits with evidence', async ({ browser, request }) => {
    const { page, token } = await asUser(browser, who.contributor)
    const mine = (await (
      await request.get('/api/org?view=my-assignments', { headers: { authorization: `Bearer ${token}` } })
    ).json()) as Array<{ assignee_email: string }>
    expect(mine.length).toBeGreaterThan(0)
    expect(mine.every((a) => a.assignee_email === who.contributor)).toBe(true)

    await page.goto('/my-tasks')
    await expect(page.getByText(code).first()).toBeVisible({ timeout: 15_000 })
    await expect(page.getByText('302-1')).toHaveCount(0) // another site's figure

    await page.goto(`/data/entry/${questionId}?assignment=${assignmentId}`)
    const value = page.locator('input[inputmode="decimal"]').first()
    await expect(value).toBeEditable({ timeout: 15_000 })
    await value.fill('123.4')
    await page
      .locator('input[type="file"]')
      .first()
      .setInputFiles({ name: 'zhaoqing-q3.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 e2e') })
    await expect(page.getByText('zhaoqing-q3.pdf').first()).toBeVisible({ timeout: 15_000 })
    await page
      .getByRole('button', { name: /Submit for review|提交审核/ })
      .first()
      .click()
    await expect
      .poll(async () => (await assignment(request, token, assignmentId))?.status, { timeout: 15_000 })
      .toBe('submitted')
  })

  test('a sibling subsidiary reviewer cannot see it', async ({ browser, request }) => {
    const { page, token } = await asUser(browser, who.otherReviewer)
    await page.goto('/workflow/review?scope=all')
    await expect(page.locator('main')).toBeVisible()
    await page.waitForLoadState('networkidle')
    await expect(page.locator('nav').getByRole('button', { name: new RegExp(code) })).toHaveCount(0)
    expect(await assignment(request, token, assignmentId)).toBeNull()
  })

  test('the entity reviewer returns it with a note', async ({ browser, request }) => {
    const { page, token } = await asUser(browser, who.reviewer)
    await openQueueItem(page, '/workflow/review', code)
    await page.getByLabel(/Comment for this decision|本次决定的备注/).fill(note)
    await page.locator('button[aria-keyshortcuts="R"]').click() // Send back / 退回修改
    await expect
      .poll(async () => (await assignment(request, token, assignmentId))?.status, { timeout: 15_000 })
      .toBe('rejected')
  })

  test('contributor reads the note and resubmits', async ({ browser, request }) => {
    const { page, token } = await asUser(browser, who.contributor)
    await page.goto(`/data/entry/${questionId}?assignment=${assignmentId}`)
    await expect(page.getByTestId('return-note')).toContainText(note, { timeout: 15_000 })
    const value = page.locator('input[inputmode="decimal"]').first()
    await expect(value).toBeEditable()
    await value.fill('125.0')
    await page
      .getByRole('button', { name: /Submit for review|提交审核/ })
      .first()
      .click()
    await expect
      .poll(async () => (await assignment(request, token, assignmentId))?.status, { timeout: 15_000 })
      .toBe('submitted')
  })

  test('the reviewer passes it and the group approver approves', async ({ browser, request }) => {
    const reviewer = await asUser(browser, who.reviewer)
    await openQueueItem(reviewer.page, '/workflow/review', code)
    await reviewer.page.locator('button[aria-keyshortcuts="A"]').click() // Pass to approval / 提交批准
    await expect
      .poll(async () => (await assignment(request, reviewer.token, assignmentId))?.status, { timeout: 15_000 })
      .toBe('reviewed')

    const { page, token } = await asUser(browser, who.approver)
    await openQueueItem(page, '/workflow/approval', code)
    await page.locator('button[aria-keyshortcuts="A"]').click() // Approve / 批准
    await expect
      .poll(async () => (await assignment(request, token, assignmentId))?.status, { timeout: 15_000 })
      .toBe('approved')
    const done = await assignment(request, token, assignmentId)
    expect(done?.approval_id).toBeTruthy()
    expect(done?.approval_hash).toMatch(/^sha256:[0-9a-f]{64}$/)
  })
})
