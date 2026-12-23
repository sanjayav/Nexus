/**
 * The AI endpoints end to end on a real (throwaway) Postgres, with a scripted
 * provider in place of the model:
 *
 *   NEXUS_TEST_PG_URL=postgresql://<you>@localhost:5432/postgres npm run test:pg
 *
 * Aeiforo (CN demo org, market cn → Chinese prompts): migration 0508; a draft
 * grounded in the approved value of the right year, cited and numeral-checked;
 * the draft inserted into a report section as cited, labelled blocks; value
 * explanation and review summary (stored per assignment version); the
 * assistant's tools under each caller's own permissions and tenant; the gap
 * cache keyed by question; the daily budget; the public demo with and without
 * PUBLIC_DEMO_AI. Skipped locally when NEXUS_TEST_PG_URL is unset; fails on CI.
 */
import { it, expect, beforeAll, afterAll, afterEach } from 'vitest'
import { createTestDb, invoke, pgDescribe, type TestDb, type TestResponse } from './pgHarness'
import { fakeProvider, messageText, okResult, type FakeProvider, type Reply } from './ai-fakes'
import type { LlmToolCall } from '../../../server/ai/providers/types'

const CN_ORG = '00000000-0000-0000-0000-0000000c0001'
const DEMO_ORG = '00000000-0000-0000-0000-000000000001'
const U = {
  owner: { sub: '00000000-0000-0000-0000-0000000c0201', email: 'zhang.lei@aeiforo-cn.example', org: CN_ORG },
  signer: { sub: '00000000-0000-0000-0000-0000000c0202', email: 'qian.hui@aeiforo-cn.example', org: CN_ORG },
  author: { sub: '00000000-0000-0000-0000-0000000c0203', email: 'he.yun@aeiforo-cn.example', org: CN_ORG },
  gso: { sub: '00000000-0000-0000-0000-0000000c0101', email: 'wang.jing@aeiforo-cn.example', org: CN_ORG },
  contributor: { sub: '00000000-0000-0000-0000-0000000c0105', email: 'liu.yang@aeiforo-cn.example', org: CN_ORG },
  foreign: { sub: '00000000-0000-0000-0000-000000000100', email: 'admin@aeiforo.com', org: DEMO_ORG },
}
type Who = keyof typeof U

let db: TestDb
const tokens: Partial<Record<Who, string>> = {}
let fake: FakeProvider
let approvedSource = '' // 305-2, approved: 273,744
let approvedItem = ''
let pendingSource = '' // 302-1, submitted
let reportId = ''
let climateSection = ''

const one = async (text: string, params: unknown[] = []) => (await db.q(text, params))[0]
const count = async (text: string, params: unknown[] = []) => Number((await one(text, params))?.n ?? 0)

async function script(replies: Reply | Reply[]): Promise<FakeProvider> {
  const { setLlmProviderFactoryForTests } = await import('../../../server/ai/llm')
  fake = fakeProvider(replies, { id: 'openai_compatible' })
  setLlmProviderFactoryForTests(() => fake.provider)
  return fake
}

const ROUTES = {
  'reports/index': () => import('../../../api/reports/index'),
  'ai/draft': () => import('../../../api/ai/draft'),
  'ai/insert-draft': () => import('../../../api/ai/insert-draft'),
  'ai/explain-value': () => import('../../../api/ai/explain-value'),
  'ai/review-summary': () => import('../../../api/ai/review-summary'),
  'ai/assistant': () => import('../../../api/ai/assistant'),
  'ai/analyze-gaps': () => import('../../../api/ai/analyze-gaps'),
} as const
type RouteFile = keyof typeof ROUTES

async function api(
  file: RouteFile,
  init: { as: Who; method?: 'GET' | 'POST'; body?: unknown; query?: Record<string, string>; lang?: string },
): Promise<TestResponse> {
  const mod = await ROUTES[file]()
  return invoke(mod.default, {
    method: init.method ?? 'POST',
    url: `/api/${file.replace(/\/index$/, '')}`,
    bearer: tokens[init.as],
    body: init.body,
    query: init.query,
    lang: init.lang,
    ip: '203.0.113.50',
  })
}
const reports = (as: Who, body: Record<string, unknown>) => api('reports/index', { as, body })
const call = (name: string, input: unknown, id = `call_${name}`): LlmToolCall => ({ id, name, input })

pgDescribe('AI platform (real Postgres)', () => {
  beforeAll(async () => {
    db = await createTestDb('ai', { cn: true })
    const { signToken } = await import('../../../server/auth/tokens')
    for (const [k, v] of Object.entries(U))
      tokens[k as Who] = await signToken({ sub: v.sub, org: v.org, email: v.email, org_region: 'us' })
    await db.q(`UPDATE org_settings SET ai_enabled = true WHERE org_id = $1`, [CN_ORG])

    const approved = await one(
      `SELECT id, questionnaire_item_id FROM question_assignments WHERE org_id = $1 AND gri_code = '305-2' AND status = 'approved' LIMIT 1`,
      [CN_ORG],
    )
    approvedSource = String(approved.id)
    approvedItem = String(approved.questionnaire_item_id)
    pendingSource = String(
      (
        await one(
          `SELECT id FROM question_assignments WHERE org_id = $1 AND gri_code = '302-1' AND status = 'submitted' LIMIT 1`,
          [CN_ORG],
        )
      ).id,
    )

    const period = String(
      (
        await one(`SELECT id FROM reporting_periods WHERE org_id = $1 AND framework_id = 'cn-sse' AND year = 2026`, [
          CN_ORG,
        ])
      ).id,
    )
    const created = await reports('owner', {
      action: 'create',
      period_id: period,
      signatory_ids: [U.signer.sub],
      section_keys: [],
    })
    expect(created.statusCode).toBe(201)
    reportId = String(created.body.id)
    climateSection = String(
      (await one(`SELECT id FROM report_sections WHERE report_id = $1 AND template_key = 'climate'`, [reportId])).id,
    )
    const assigned = await reports('owner', {
      action: 'assign-section',
      section_id: climateSection,
      owner_id: U.author.sub,
      reviewer_id: null,
      due_date: null,
    })
    expect(assigned.statusCode).toBe(200)
  }, 180_000)

  afterEach(async () => {
    const { setLlmProviderFactoryForTests } = await import('../../../server/ai/llm')
    setLlmProviderFactoryForTests(null)
    delete process.env.PUBLIC_DEMO_AI
  })

  afterAll(async () => {
    await db?.close()
  })

  it('migration 0508: tables with row-level security, the budget column and the question hash', async () => {
    const tables = await db.q(
      `SELECT c.relname, c.relrowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relname = ANY($1::text[]) ORDER BY c.relname`,
      [['ai_usage', 'ai_drafts', 'ai_draft_insertions', 'ai_review_summaries']],
    )
    expect(tables).toEqual([
      { relname: 'ai_draft_insertions', relrowsecurity: true },
      { relname: 'ai_drafts', relrowsecurity: true },
      { relname: 'ai_review_summaries', relrowsecurity: true },
      { relname: 'ai_usage', relrowsecurity: true },
    ])
    const cols = await db.q(
      `SELECT table_name, column_name FROM information_schema.columns
        WHERE (table_name = 'org_settings' AND column_name = 'ai_daily_token_budget')
           OR (table_name = 'ai_gap_analyses' AND column_name = 'question_hash') ORDER BY table_name`,
    )
    expect(cols.map((c) => c.column_name)).toEqual(['question_hash', 'ai_daily_token_budget'])
    // Re-running the migration file is a no-op.
    const { readFileSync } = await import('node:fs')
    await db.q(readFileSync('db/migrations/0508_ai_platform.sql', 'utf8'))
  })

  let draftId = ''

  it('draft: grounded in the approved value of the year, cited, numeral-checked, stored, metered and audited', async () => {
    await script(
      okResult({
        text: '## 应对气候变化\n\n本公司范围2 排放量为 {{v1}}，较上年下降 8%。',
        usage: { tokensIn: 900, tokensOut: 60, cached: 0 },
      }),
    )
    const r = await api('ai/draft', {
      as: 'author',
      body: { questionnaireItemId: approvedItem, reportingYear: 2026, framework: 'cn-sse' },
    })
    expect(r.statusCode, JSON.stringify(r.body)).toBe(200)
    const body = r.body as {
      draftId: string
      text: string
      citations: Array<Record<string, unknown>>
      numerals: { verified: boolean; unverified: Array<{ text: string }> }
      grounding: { reportingYear: number; sources: number }
      segments: Array<{ t: string; text: string }>
    }
    expect(body.grounding.reportingYear).toBe(2026)
    expect(body.grounding.sources).toBeGreaterThan(0)
    expect(body.text).toContain('273,744 吨二氧化碳当量')
    expect(body.citations).toHaveLength(1)
    expect(body.citations[0]).toMatchObject({
      key: 'v1',
      kind: 'value',
      value: '273744',
      code: '305-2',
      assignmentId: approvedSource,
      year: 2026,
    })
    expect(String(body.citations[0].contentHash)).toMatch(/^sha256:[0-9a-f]{64}$/)
    expect(body.citations[0].href).toBe(`/data/entry/${approvedItem}?assignment=${approvedSource}`)
    // The cited figure is verified by construction; the percentage the model typed is not.
    expect(body.numerals.verified).toBe(false)
    expect(body.numerals.unverified.map((u) => u.text)).toEqual(['8%'])
    expect(r.body).toMatchObject({
      ai_generated: true,
      ai_provider: 'openai_compatible',
      locale: 'zh',
      ai_label: '本内容由人工智能生成，使用前请审核',
    })

    // A mainland organisation gets the Chinese prompt and Chinese source lines.
    expect(fake.calls[0].system).toContain('使用简体中文')
    expect(fake.calls[0].system).toContain('佐证材料（evidence）')
    const prompt = messageText(fake.calls[0])
    expect(prompt).toContain('{{v1}} = 273,744 吨二氧化碳当量 | 305-2')
    expect(prompt).toContain('报告年度: 2026')

    draftId = body.draftId
    expect(
      await one(`SELECT action, org_id, reporting_year, provider FROM ai_drafts WHERE id = $1`, [draftId]),
    ).toEqual({
      action: 'draft',
      org_id: CN_ORG,
      reporting_year: 2026,
      provider: 'openai_compatible',
    })
    expect(
      await one(
        `SELECT feature, tokens_in, tokens_out, status, is_demo, user_id FROM ai_usage WHERE org_id = $1 ORDER BY created_at DESC LIMIT 1`,
        [CN_ORG],
      ),
    ).toEqual({ feature: 'draft', tokens_in: 900, tokens_out: 60, status: 'ok', is_demo: false, user_id: U.author.sub })
    const audit = await one(
      `SELECT user_id, resource_type, resource_id, details FROM audit_log WHERE org_id = $1 AND action = 'ai.draft' ORDER BY created_at DESC LIMIT 1`,
      [CN_ORG],
    )
    expect(audit).toMatchObject({ user_id: U.author.sub, resource_type: 'ai_draft', resource_id: draftId })
    expect(audit.details).toMatchObject({
      action: 'draft',
      citations: 1,
      unverified_numerals: 1,
      tokens_in: 900,
      status: 'ok',
    })
    // Prompt and answer text are never written to the audit trail.
    expect(JSON.stringify(audit.details)).not.toContain('273')
  })

  it('draft: another year or another tenant grounds on nothing; a contributor may not draft', async () => {
    await script(okResult({ text: '该年度 {{v1}} 暂无数据。' }))
    const otherYear = await api('ai/draft', {
      as: 'author',
      body: { questionnaireItemId: approvedItem, reportingYear: 2019 },
    })
    expect(otherYear.body).toMatchObject({ grounding: { reportingYear: 2019, sources: 0 }, citations: [] })
    expect(String(otherYear.body.text)).toContain('【数据未提供】')
    expect(messageText(fake.calls[0])).not.toContain('273,744')

    await db.q(`INSERT INTO org_settings (org_id) VALUES ($1) ON CONFLICT (org_id) DO UPDATE SET ai_enabled = true`, [
      DEMO_ORG,
    ])
    await script(okResult({ text: 'No figures.' }))
    const foreign = await api('ai/draft', {
      as: 'foreign',
      body: { questionnaireItemId: approvedItem, reportingYear: 2026 },
    })
    expect(foreign.statusCode, JSON.stringify(foreign.body)).toBe(200)
    expect(messageText(fake.calls[0])).not.toContain('273,744')

    const refused = await api('ai/draft', { as: 'contributor', body: { section: '305' } })
    expect(refused.statusCode).toBe(403)
    expect(refused.body).toMatchObject({ code: 'forbidden' })
  })

  it('insert-draft: the accepted draft lands in the section as cited, labelled blocks', async () => {
    const before = await one(`SELECT revision FROM report_sections WHERE id = $1`, [climateSection])
    const base = Number(before.revision)
    const usageBefore = await count(`SELECT COUNT(*)::int AS n FROM ai_usage`)

    // Only the person who generated the draft: to anyone else its id behaves like a missing one,
    // in the same organisation (a contributor here, the report owner below) or another.
    const contributor = await api('ai/insert-draft', {
      as: 'contributor',
      body: { draftId, sectionId: climateSection, baseRevision: base },
    })
    expect(contributor.statusCode).toBe(404)
    expect(contributor.body).toMatchObject({ code: 'ai_draft_not_found' })
    const foreign = await api('ai/insert-draft', {
      as: 'foreign',
      body: { draftId, sectionId: climateSection, baseRevision: base },
    })
    expect(foreign.statusCode).toBe(404)
    expect(foreign.body).toMatchObject({ code: 'ai_draft_not_found' })
    // The report owner may edit this section, but the draft is the author's.
    const colleague = await api('ai/insert-draft', {
      as: 'owner',
      body: { draftId, sectionId: climateSection, baseRevision: base },
    })
    expect(colleague.statusCode, JSON.stringify(colleague.body)).toBe(404)
    expect(colleague.body).toMatchObject({ code: 'ai_draft_not_found' })

    const r = await api('ai/insert-draft', {
      as: 'author',
      body: { draftId, sectionId: climateSection, baseRevision: base },
    })
    expect(r.statusCode, JSON.stringify(r.body)).toBe(200)
    const out = r.body as { revision: number; blockIds: string[]; citationIds: string[]; ai_label: string }
    expect(out.revision).toBe(base + 1)
    expect(out.blockIds).toHaveLength(2)
    expect(out.citationIds).toHaveLength(1)
    expect(r.body).toMatchObject({ ai_generated: true, locale: 'zh', ai_provider: 'openai_compatible' })

    const section = await one(`SELECT body, revision, status FROM report_sections WHERE id = $1`, [climateSection])
    const blocks = (
      section.body as { blocks: Array<{ id: string; type: string; runs: Array<Record<string, string>> }> }
    ).blocks
    expect(blocks.map((b) => b.type)).toEqual(['h', 'p'])
    expect(blocks[0].runs).toEqual([{ t: 'text', text: '应对气候变化' }])
    expect(blocks[1].runs).toEqual([
      { t: 'text', text: '本公司范围2 排放量为 ' },
      { t: 'cite', id: out.citationIds[0] },
      { t: 'text', text: '，较上年下降 8%。' },
    ])
    expect(section.status).toBe('drafting')
    // The figure in the report is the pinned approval, not text the model produced.
    const citation = await one(
      `SELECT assignment_id, trim_scale(value)::text AS value, approval_id IS NOT NULL AS pinned FROM report_citations WHERE id = $1`,
      [out.citationIds[0]],
    )
    expect(citation).toEqual({ assignment_id: approvedSource, value: '273744', pinned: true })
    // No model call: nothing metered.
    expect(await count(`SELECT COUNT(*)::int AS n FROM ai_usage`)).toBe(usageBefore)
    expect(
      await count(
        `SELECT COUNT(*)::int AS n FROM audit_log WHERE org_id = $1 AND action = 'ai.draft_inserted' AND resource_id = $2`,
        [CN_ORG, climateSection],
      ),
    ).toBe(1)

    // The label travels with the blocks.
    const prov = await api('ai/insert-draft', { as: 'author', method: 'GET', query: { section_id: climateSection } })
    expect(prov.statusCode).toBe(200)
    expect(prov.body).toMatchObject({ sectionId: climateSection, ai_label: '本内容由人工智能生成，使用前请审核' })
    const marked = prov.body.blocks as Array<Record<string, unknown>>
    expect(marked.map((b) => b.blockId).sort()).toEqual([...out.blockIds].sort())
    expect(marked[0]).toMatchObject({ draftId, action: 'draft', ai_provider: 'openai_compatible' })
    expect(
      (await api('ai/insert-draft', { as: 'foreign', method: 'GET', query: { section_id: climateSection } }))
        .statusCode,
    ).toBe(404)

    // A stale revision is a conflict, as in the editor; a missing anchor block too.
    const stale = await api('ai/insert-draft', {
      as: 'author',
      body: { draftId, sectionId: climateSection, baseRevision: base },
    })
    expect(stale.statusCode).toBe(409)
    const gone = await api('ai/insert-draft', {
      as: 'author',
      body: { draftId, sectionId: climateSection, baseRevision: base + 1, afterBlockId: 'no-such-block' },
    })
    expect(gone.statusCode).toBe(409)
    expect(gone.body).toMatchObject({ code: 'ai_block_not_found' })

    // Replacing the first inserted paragraph with the draft again keeps the section consistent.
    const again = await api('ai/insert-draft', {
      as: 'author',
      body: { draftId, sectionId: climateSection, baseRevision: base + 1, replaceBlockIds: [out.blockIds[1]] },
    })
    expect(again.statusCode, JSON.stringify(again.body)).toBe(200)
    // The replaced block's citation is gone with it; the new one exists.
    expect(await count(`SELECT COUNT(*)::int AS n FROM report_citations WHERE section_id = $1`, [climateSection])).toBe(
      1,
    )
    const after = await api('ai/insert-draft', { as: 'author', method: 'GET', query: { section_id: climateSection } })
    const ids = (after.body.blocks as Array<{ blockId: string }>).map((b) => b.blockId)
    expect(ids).not.toContain(out.blockIds[1])
    expect(ids).toContain(out.blockIds[0])
    expect(ids).toHaveLength(3)
  })

  it('explain-value: built from stored facts, cited; invisible assignments are 404', async () => {
    await script(okResult({ text: '该填报值为 273,744 吨二氧化碳当量 [c1]，当前状态为已通过 [c2]。另见 [c99]。' }))
    const r = await api('ai/explain-value', { as: 'gso', body: { assignmentId: approvedSource } })
    expect(r.statusCode, JSON.stringify(r.body)).toBe(200)
    const body = r.body as {
      text: string
      citations: Array<{ key: string; kind: string; id: string }>
      numerals: { verified: boolean }
    }
    expect(body.text).toBe('该填报值为 273,744 吨二氧化碳当量 [c1]，当前状态为已通过 [c2]。另见 。')
    expect(body.citations.map((c) => c.key)).toEqual(['c1', 'c2'])
    expect(body.citations[0]).toMatchObject({ kind: 'assignment', id: approvedSource })
    expect(body.numerals.verified).toBe(true)
    const facts = messageText(fake.calls[0])
    expect(facts).toContain('[c1] 填报值: 273,744 吨二氧化碳当量')
    expect(facts).toContain('状态: 已通过')
    expect(fake.calls[0].system).toContain('事实')

    expect((await api('ai/explain-value', { as: 'foreign', body: { assignmentId: approvedSource } })).statusCode).toBe(
      404,
    )
    expect(fake.calls).toHaveLength(1)
  })

  it('review-summary: stored per assignment version and language; a new version gets a new summary', async () => {
    const reply = okResult({
      text: '',
      json: {
        summary: '已提交 302-1 的填报值 [c1]，当前待审核 [c2]。',
        points: [
          { kind: 'evidence', text: '佐证材料情况见 [c3]。' },
          { kind: 'made-up', text: 'dropped' },
          { kind: 'note', text: '[c98]' },
        ],
      },
      usage: { tokensIn: 400, tokensOut: 80, cached: 0 },
    })
    await script(reply)
    const first = await api('ai/review-summary', { as: 'gso', body: { assignmentId: pendingSource } })
    expect(first.statusCode, JSON.stringify(first.body)).toBe(200)
    const body = first.body as {
      cached: boolean
      rowVersion: number
      summary: string
      points: Array<{ kind: string; text: string }>
      facts: { status: string; evidenceCount: number; value: string | null }
      citations: Array<{ key: string }>
    }
    expect(body.cached).toBe(false)
    expect(body.summary).toContain('[c1]')
    // Unknown kinds and points left empty once a dangling marker is removed are dropped.
    expect(body.points.map((p) => p.kind)).toEqual(['evidence'])
    expect(body.facts.status).toBe('submitted')
    expect(body.citations.map((c) => c.key)).toEqual(['c1', 'c2', 'c3'])
    expect(fake.calls[0].json?.name).toBe('review_summary')
    expect(fake.calls).toHaveLength(1)

    // Same version: served from the store, no model call, facts recomputed live.
    const usage = await count(`SELECT COUNT(*)::int AS n FROM ai_usage WHERE feature = 'review_summary'`)
    const second = await api('ai/review-summary', { as: 'gso', body: { assignmentId: pendingSource } })
    expect(second.body).toMatchObject({
      cached: true,
      rowVersion: body.rowVersion,
      summary: body.summary,
      ai_generated: true,
    })
    expect(fake.calls).toHaveLength(1)
    expect(await count(`SELECT COUNT(*)::int AS n FROM ai_usage WHERE feature = 'review_summary'`)).toBe(usage)

    // Another language is another summary.
    await api('ai/review-summary', { as: 'gso', body: { assignmentId: pendingSource }, lang: 'en' })
    const callsAfterEn = fake.calls.length

    // The assignment changes → new version → new summary; regenerate asks again for the same version.
    await db.q(`UPDATE question_assignments SET row_version = row_version + 1 WHERE id = $1`, [pendingSource])
    const third = await api('ai/review-summary', { as: 'gso', body: { assignmentId: pendingSource } })
    expect(third.body).toMatchObject({ cached: false, rowVersion: body.rowVersion + 1 })
    expect(fake.calls.length).toBe(callsAfterEn + 1)
    const forced = await api('ai/review-summary', {
      as: 'gso',
      body: { assignmentId: pendingSource, regenerate: true },
    })
    expect(forced.body).toMatchObject({ cached: false })
    expect(fake.calls.length).toBe(callsAfterEn + 2)
    expect(
      await count(`SELECT COUNT(*)::int AS n FROM ai_review_summaries WHERE assignment_id = $1 AND row_version = $2`, [
        pendingSource,
        body.rowVersion + 1,
      ]),
    ).toBe(1)

    expect((await api('ai/review-summary', { as: 'foreign', body: { assignmentId: pendingSource } })).statusCode).toBe(
      404,
    )
  })

  it('assistant: tools read with the caller’s permissions and tenant', async () => {
    const ask = (as: Who, tool: LlmToolCall, answer: string) =>
      script([okResult({ toolCalls: [tool] }), okResult({ text: answer })]).then(() =>
        api('ai/assistant', {
          as,
          body: {
            stream: false,
            messages: [{ role: 'user', content: '2026 年范围2 排放量是多少？' }],
            context: { route: '/reports', scope: 'all' },
          },
        }),
      )
    const toolResult = () => {
      const m = fake.calls[1].messages.at(-1)!
      return m.role === 'tool' ? (JSON.parse(m.content) as Record<string, unknown>) : {}
    }

    const owner = await ask(
      'owner',
      call('list_approved_values', { reporting_year: 2026, code: '305-2' }),
      '2026 年范围2 排放量为 273744 [c1]。',
    )
    expect(owner.statusCode, JSON.stringify(owner.body)).toBe(200)
    expect(toolResult()).toMatchObject({ status: 'ok', reporting_year: 2026 })
    const citations = owner.body.citations as Array<Record<string, unknown>>
    expect(citations[0]).toMatchObject({
      key: 'c1',
      kind: 'value',
      value: '273744',
      code: '305-2',
      assignmentId: approvedSource,
    })
    expect(owner.body).toMatchObject({
      stopReason: 'complete',
      numerals: { verified: true },
      ai_generated: true,
      locale: 'zh',
    })
    expect((owner.body.steps as Array<Record<string, unknown>>)[0]).toMatchObject({
      status: 'done',
      title: '读取已通过数据',
    })

    // Another tenant asking for the same code and year sees none of it.
    await ask('foreign', call('list_approved_values', { reporting_year: 2026, code: '305-2' }), 'Nothing.')
    expect(JSON.stringify(toolResult())).not.toContain('273744')

    // A contributor has no audit.view: the tool is denied and reads nothing.
    const denied = await ask('contributor', call('list_audit_entries', {}), '无权查看操作日志。')
    expect(toolResult()).toMatchObject({ status: 'denied' })
    expect((denied.body.steps as Array<Record<string, unknown>>)[0]).toMatchObject({
      status: 'denied',
      summary: '无访问权限',
    })

    // "My work" is the caller's own assignments only.
    await ask('contributor', call('list_my_work', {}), '如下。')
    const mine = toolResult() as { total: number; items: Array<{ assignment_id: string }> }
    const own = await count(
      `SELECT COUNT(*)::int AS n FROM question_assignments WHERE org_id = $1 AND (assignee_user_id = $2 OR lower(assignee_email) = $3)`,
      [CN_ORG, U.contributor.sub, U.contributor.email],
    )
    expect(mine.total).toBe(own)

    // An assignment of another tenant is invisible by id.
    await ask('foreign', call('get_assignment', { assignment_id: approvedSource }), 'Not visible.')
    expect(toolResult()).toMatchObject({ status: 'ok', count: 0 })
    expect(JSON.stringify(toolResult())).not.toContain('273744')

    // The rule-based checks run through the same view as the page.
    const checks = await ask('gso', call('list_anomalies', { limit: 5 }), '见异常预警。')
    expect(checks.statusCode).toBe(200)
    expect(toolResult()).toMatchObject({ status: 'ok' })
  })

  it('gap analysis: the stored answer belongs to its question', async () => {
    const reply = okResult({
      text: '',
      json: { summary: '缺口摘要', missingCount: 0, missingItems: [], recommendedNextSteps: [] },
    })
    await script(reply)
    const ask = (question: string) =>
      api('ai/analyze-gaps', {
        as: 'gso',
        body: { frameworkId: 'cn-sse', frameworkName: '沪深北交易所可持续发展报告指引', reportingYear: 2026, question },
      })
    const a = await ask('还缺哪些披露项？')
    expect(a.statusCode, JSON.stringify(a.body)).toBe(200)
    expect(a.body).toMatchObject({ cached: false })
    expect(messageText(fake.calls[0])).toContain('沪深北交易所可持续发展报告指引')
    expect((await ask('还缺哪些披露项？')).body).toMatchObject({ cached: true })
    expect((await ask('  还缺哪些披露项？ ')).body).toMatchObject({ cached: true })
    expect(fake.calls).toHaveLength(1)
    expect((await ask('数据质量有什么问题？')).body).toMatchObject({ cached: false })
    expect(fake.calls).toHaveLength(2)
  })

  it('daily budget: a spent budget refuses before the model is called', async () => {
    await script(okResult({ text: 'x' }))
    await db.q(`UPDATE org_settings SET ai_daily_token_budget = 1 WHERE org_id = $1`, [CN_ORG])
    try {
      const r = await api('ai/draft', { as: 'author', body: { section: '305' } })
      expect(r.statusCode).toBe(429)
      expect(r.body).toMatchObject({ code: 'ai_budget_exceeded' })
      expect(r.headers['retry-after']).toBeDefined()
      expect(fake.calls).toHaveLength(0)
      // A stored review summary is still served: it costs nothing.
      const stored = await api('ai/review-summary', { as: 'gso', body: { assignmentId: pendingSource } })
      expect(stored.body).toMatchObject({ cached: true })
    } finally {
      await db.q(`UPDATE org_settings SET ai_daily_token_budget = NULL WHERE org_id = $1`, [CN_ORG])
    }
  })

  it('AI switched off for the organisation: every AI endpoint refuses, stored content included', async () => {
    await script(okResult({ text: 'x' }))
    await db.q(`UPDATE org_settings SET ai_enabled = false WHERE org_id = $1`, [CN_ORG])
    try {
      for (const [file, body] of [
        ['ai/draft', { section: '305' }],
        ['ai/explain-value', { assignmentId: approvedSource }],
        ['ai/review-summary', { assignmentId: pendingSource }],
        ['ai/assistant', { messages: [{ role: 'user', content: 'hi' }] }],
      ] as const) {
        const r = await api(file, { as: 'author', body })
        expect(r.statusCode, file).toBe(403)
        expect(r.body, file).toMatchObject({ code: 'ai_disabled' })
      }
      const avail = await api('ai/assistant', { as: 'author', method: 'GET' })
      expect(avail.body).toMatchObject({ available: false, reason: 'ai_disabled' })
      expect(fake.calls).toHaveLength(0)
    } finally {
      await db.q(`UPDATE org_settings SET ai_enabled = true WHERE org_id = $1`, [CN_ORG])
    }
  })

  it('public demo: AI refused by default; PUBLIC_DEMO_AI=on opens only the read-only assistant', async () => {
    await db.q(`UPDATE organisations SET is_public_demo = true, trial_ends_at = NULL WHERE id = $1`, [DEMO_ORG])
    try {
      const ask = { stream: false, messages: [{ role: 'user', content: 'How many reports are there?' }] }
      await script([okResult({ toolCalls: [call('list_reports', {})] }), okResult({ text: 'See the list.' })])
      const refused = await api('ai/assistant', { as: 'foreign', body: ask })
      expect(refused.statusCode).toBe(403)
      expect(refused.body).toMatchObject({ code: 'demo_read_only' })
      expect(fake.calls).toHaveLength(0)

      process.env.PUBLIC_DEMO_AI = 'on'
      const auditBefore = await count(`SELECT COUNT(*)::int AS n FROM audit_log WHERE org_id = $1`, [DEMO_ORG])
      const ok = await api('ai/assistant', { as: 'foreign', body: ask })
      expect(ok.statusCode, JSON.stringify(ok.body)).toBe(200)
      expect(ok.body).toMatchObject({ stopReason: 'complete', text: 'See the list.' })
      expect(fake.calls[0].system).toContain('public demonstration')
      // Metered against the demo's shared budget, but nothing in the demo's audit trail.
      expect(
        await one(`SELECT feature, is_demo FROM ai_usage WHERE org_id = $1 ORDER BY created_at DESC LIMIT 1`, [
          DEMO_ORG,
        ]),
      ).toEqual({
        feature: 'assistant',
        is_demo: true,
      })
      expect(await count(`SELECT COUNT(*)::int AS n FROM audit_log WHERE org_id = $1`, [DEMO_ORG])).toBe(auditBefore)
      expect((await api('ai/assistant', { as: 'foreign', method: 'GET' })).body).toMatchObject({
        available: true,
        demo: true,
      })

      // Everything else stays shut, flag or not.
      for (const [file, body] of [
        ['ai/draft', { section: '305' }],
        ['ai/explain-value', { assignmentId: approvedSource }],
        ['ai/review-summary', { assignmentId: pendingSource }],
        ['ai/insert-draft', { draftId, sectionId: climateSection, baseRevision: 0 }],
        ['ai/analyze-gaps', { frameworkId: 'gri', reportingYear: 2026, question: 'x' }],
      ] as const) {
        const r = await api(file, { as: 'foreign', body })
        expect(r.statusCode, file).toBe(403)
        expect(r.body, file).toMatchObject({ code: 'demo_read_only' })
      }
    } finally {
      await db.q(`UPDATE organisations SET is_public_demo = false WHERE id = $1`, [DEMO_ORG])
    }
  })
})
