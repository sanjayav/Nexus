import { test, expect, type Browser, type Page } from '@playwright/test'
import { submitPasswordSignIn } from './support/signIn'

/**
 * The report lifecycle in the Aeiforo demo org, in Chinese:
 *   report owner 张磊 creates 《2026 年度可持续发展报告》 and assigns chapters →
 *   section author 何芸 writes with data citations; an unapproved citation
 *   blocks 提交审核 until removed → 张磊 finalises (another person) →
 *   read-through → freeze into a hashed candidate → board signatory 钱慧 signs
 *   the hash and records the board resolution → 张磊 locks v1.0 and publishes →
 *   the public verify page reports 核验通过 (recomputed in the browser too) →
 *   the PDF downloads.
 *
 * Creates the cn-sse 2026 report, so it needs a fresh seeded stack:
 *   npm run db:reset:local && dev-api + vite
 *   E2E_DEMO_PASSWORD=demo2026 E2E_BASE_URL=http://localhost:5203 npx playwright test report-lifecycle
 */
const PASSWORD = process.env.E2E_DEMO_PASSWORD
const DOMAIN = 'aeiforo-cn.example'
const OWNER = `zhang.lei@${DOMAIN}`
const AUTHOR = `he.yun@${DOMAIN}`
const SIGNER = `qian.hui@${DOMAIN}`

test.describe.configure({ mode: 'serial', timeout: 90_000 })
test.skip(!PASSWORD, 'needs E2E_DEMO_PASSWORD and the seeded local stack')

const sessions = new Map<string, { token: string; user: string }>()
async function asUser(browser: Browser, email: string): Promise<Page> {
  const context = await browser.newContext({ acceptDownloads: true })
  const page = await context.newPage()
  const saved = sessions.get(email)
  await page.addInitScript((s) => {
    try {
      localStorage.setItem('aeiforo_lng', 'zh')
      // The first-visit product tour would cover the page.
      for (const id of ['c0201', 'c0202', 'c0203'])
        localStorage.setItem(`aeiforo_tour_completed_00000000-0000-0000-0000-0000000${id}`, '1')
      if (s) {
        localStorage.setItem('aeiforo_token', s.token)
        localStorage.setItem('aeiforo_auth_user', s.user)
      }
    } catch {
      /* ignore */
    }
  }, saved ?? null)
  if (saved) return page
  await page.goto('/login')
  await submitPasswordSignIn(page, email)
  await expect(page).not.toHaveURL(/\/login/, { timeout: 20_000 })
  const token = await page.evaluate(() => localStorage.getItem('aeiforo_token'))
  const user = await page.evaluate(() => localStorage.getItem('aeiforo_auth_user'))
  sessions.set(email, { token: token!, user: user! })
  return page
}

let reportUrl = ''
const dialog = (page: Page) => page.getByRole('dialog')
const confirmIn = async (page: Page, name: string | RegExp) => {
  await dialog(page).getByRole('button', { name }).click()
  await expect(dialog(page)).toBeHidden({ timeout: 30_000 })
}
async function openSection(page: Page, number: string) {
  await page
    .getByRole('navigation', { name: '目录' })
    .getByRole('button', { name: new RegExp(`^${number.replace('.', '\\.')}`) })
    .click()
  await expect(page.getByTestId('section-title')).toContainText(number)
}
async function write(page: Page, text: string) {
  await page.getByRole('button', { name: '编辑', exact: true }).click()
  const box = page.getByRole('textbox', { name: /章节/ })
  await expect(box).toHaveAttribute('contenteditable', 'true')
  await box.click()
  await page.keyboard.type(text)
  return box
}
async function finishEditing(page: Page) {
  await page.getByRole('button', { name: '完成编辑' }).click()
  await expect(page.getByRole('button', { name: '编辑', exact: true })).toBeVisible({ timeout: 15_000 })
}

test('owner creates the report and assigns chapters', async ({ browser }) => {
  const page = await asUser(browser, OWNER)
  await page.goto('/reports')
  await page.getByRole('button', { name: '创建报告' }).first().click()
  const sheet = dialog(page)
  await sheet.locator('select[name="period"]').selectOption({ label: '2026 年度 · 交易所可持续发展报告指引' })
  await sheet.getByLabel('钱慧').check()
  // Only the mandatory chapters for this run.
  for (const box of await sheet.locator('fieldset').nth(1).locator('input[type="checkbox"]:not([disabled])').all())
    await box.uncheck()
  await sheet.getByRole('button', { name: '创建报告' }).click()
  await expect(page).toHaveURL(/\/reports\/[0-9a-f-]{36}/, { timeout: 20_000 })
  reportUrl = new URL(page.url()).pathname
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('2026 年度可持续发展报告')
  await expect(page.getByTestId('report-state')).toHaveText('编制中')

  for (const number of ['1', '4.2', '5.1']) {
    await openSection(page, number)
    await page.getByRole('tab', { name: '章节' }).click()
    await page.locator('select[name="section-owner"]').selectOption({ label: '何芸' })
    await page.locator('select[name="section-reviewer"]').selectOption({ label: '张磊' })
    await page.getByRole('button', { name: '保存' }).click()
    await expect(page.getByText('章节分工已保存').first()).toBeVisible()
  }
})

test('author writes with citations; an unapproved citation blocks submit', async ({ browser }) => {
  const page = await asUser(browser, AUTHOR)
  await page.goto(reportUrl)
  await openSection(page, '5.1')
  await write(page, '2026 年，宜宾基地范围二排放为 ')
  await page.getByRole('tab', { name: '数据' }).click()
  const approved = page
    .getByTestId('source-row')
    .filter({ hasText: '305-2' })
    .filter({ hasText: '已通过' })
    .filter({ hasText: '宜宾' })
    .first()
  await approved.getByRole('button', { name: /插入/ }).click()
  await page.keyboard.type('，全年用电量为 ')
  const pending = page.getByTestId('source-row').filter({ hasText: '302-1' }).filter({ hasText: '待审核' }).first()
  await pending.getByRole('button', { name: /插入/ }).click()
  const box = page.getByRole('textbox', { name: /章节/ })
  await expect(box).toContainText('273,744 吨二氧化碳当量')
  await expect(box).toContainText('【待审批数据：')
  await finishEditing(page)

  await expect(page.getByTestId('submit-blockers')).toContainText('只能引用已通过的数据')
  await expect(page.getByRole('button', { name: '提交审核' })).toBeDisabled()

  // Remove the unapproved figure, then submission is allowed.
  await page.getByRole('button', { name: '编辑', exact: true }).click()
  await expect(box).toHaveAttribute('contenteditable', 'true')
  await box.evaluate((el) => {
    el.querySelector('[data-tone="pending"]')?.remove()
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await finishEditing(page)
  await expect(page.getByTestId('submit-blockers')).toHaveCount(0)
  await page.getByRole('button', { name: '提交审核' }).click()
  await expect(page.getByText('已提交审核').first()).toBeVisible()

  for (const [number, text] of [
    ['4.2', '公司按照双重重要性原则识别并评估可持续发展议题。'],
    ['1', '本报告涵盖 Aeiforo（中国）控股集团及纳入合并范围的单位，报告期为 2026 年度。'],
  ] as const) {
    await openSection(page, number)
    await write(page, text)
    await finishEditing(page)
    await page.getByRole('button', { name: '提交审核' }).click()
    await expect(page.getByText('已提交审核').first()).toBeVisible()
  }

  await page.goto(`${reportUrl}/read`)
  await expect(page.getByText('273,744 吨二氧化碳当量')).toBeVisible()
  await page.getByRole('button', { name: '我已通读全文' }).click()
  await expect(page.getByRole('button', { name: '已记录通读' })).toBeDisabled()
})

test('another person finalises, reads through and freezes the candidate', async ({ browser }) => {
  const page = await asUser(browser, OWNER)
  await page.goto(reportUrl)
  for (const number of ['1', '4.2', '5.1']) {
    await openSection(page, number)
    await page.getByRole('button', { name: '定稿', exact: true }).click()
    await expect(page.getByText('章节已定稿').first()).toBeVisible()
  }
  await page.getByRole('tab', { name: '签批' }).click()
  await page.getByRole('button', { name: '发起通读' }).click()
  await confirmIn(page, '发起通读')
  await expect(page.getByTestId('report-state')).toHaveText('通读中')

  await page.getByRole('link', { name: '通读全文' }).click()
  await page.getByRole('button', { name: '我已通读全文' }).click()
  await expect(page.getByRole('button', { name: '已记录通读' })).toBeDisabled()
  await page.goto(`${reportUrl}?panel=signoff`)
  await page.getByRole('button', { name: '冻结并提交签批' }).click()
  await confirmIn(page, '冻结并提交签批')
  await expect(page.getByTestId('report-state')).toHaveText('待签批')
  await expect(page.getByRole('heading', { name: '版本 v1.0-rc1' })).toBeVisible()
  await expect(page.getByTestId('content-hash').first()).toHaveText(/^[0-9a-f]{64}$/)
})

test('the board signatory signs the hash and records the board resolution', async ({ browser }) => {
  const page = await asUser(browser, SIGNER)
  await page.goto('/reports')
  await page.getByRole('link', { name: '2026 年度可持续发展报告' }).first().click()
  await page.getByRole('tab', { name: '签批' }).click()
  const hash = (await page.getByTestId('content-hash').first().textContent())!.trim()
  await page.getByRole('button', { name: '签批', exact: true }).click()
  await expect(dialog(page)).toContainText('v1.0-rc1')
  await expect(dialog(page)).toContainText(hash.slice(0, 12))
  await dialog(page).getByRole('checkbox').check()
  await confirmIn(page, '签批 v1.0-rc1')
  await expect(page.getByTestId('signatory').filter({ hasText: '钱慧' })).toContainText('签批于')

  await page.getByRole('button', { name: '记录董事会决议' }).click()
  await dialog(page).locator('input[name="resolution-no"]').fill('第五届董事会第十次会议决议')
  await confirmIn(page, '记录董事会决议')
  await expect(page.getByText(/决议编号：第五届董事会第十次会议决议/)).toBeVisible()
})

test('owner locks v1.0, publishes, verifies and downloads the PDF', async ({ browser }) => {
  const page = await asUser(browser, OWNER)
  await page.goto(`${reportUrl}?panel=signoff`)
  await page.getByRole('button', { name: '锁定定稿' }).click()
  await confirmIn(page, '锁定定稿')
  await expect(page.getByTestId('report-state')).toHaveText('已锁定')
  await page.getByRole('button', { name: '发布 v1.0' }).click()
  await dialog(page).getByRole('checkbox').check()
  await confirmIn(page, '发布 v1.0')
  await expect(page.getByTestId('report-state')).toHaveText('已发布', { timeout: 60_000 })

  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: '下载 PDF' }).click()
  const file = await download
  expect(file.suggestedFilename()).toMatch(/\.pdf$/)
  expect((await file.createReadStream()) !== null).toBe(true)

  const href = await page.getByRole('link', { name: '核验' }).first().getAttribute('href')
  expect(href).toMatch(/^\/verify\//)
  await page.goto(href!)
  await expect(page.getByTestId('verify-verdict')).toHaveText('核验通过：与发布版本一致', { timeout: 20_000 })
  await expect(page.getByTestId('check-content')).toContainText('一致')
  await expect(page.getByTestId('check-browser')).toContainText('浏览器已独立重新计算内容指纹：一致')
})
