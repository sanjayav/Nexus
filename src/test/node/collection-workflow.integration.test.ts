/**
 * Collection workflow (M5, M6, M8) — real handlers against a real Postgres.
 *
 *   NEXUS_TEST_PG_URL=postgresql://<you>@localhost:5432/<your db> npm test
 *
 * Creates a throwaway database next to NEXUS_TEST_PG_URL, applies the
 * migrations + reference + demo seeds (both demo orgs), runs the checks,
 * drops it. Skipped when NEXUS_TEST_PG_URL is unset.
 *
 * Cast (Aeiforo demo org): 林晓彤 contributor at 肇庆基地 (under Aeiforo 储能),
 * 吴敏 reviewer of Aeiforo 储能, 李明轩 reviewer of Aeiforo 新材料 (a sibling
 * subsidiary), 王静 group approver, 周振华 tenant admin.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { pgDescribe, demoAsOrdinaryTenant } from './pgHarness'
import type { VercelRequest, VercelResponse } from '@vercel/node'

const ADMIN_URL = process.env.NEXUS_TEST_PG_URL
const run = pgDescribe

const CN_ORG = '00000000-0000-0000-0000-0000000c0001'
const DEMO_ORG = '00000000-0000-0000-0000-000000000001'
const U = {
  zhou: { sub: '00000000-0000-0000-0000-0000000c0100', email: 'zhou.zhenhua@aeiforo-cn.example', org: CN_ORG },
  wang: { sub: '00000000-0000-0000-0000-0000000c0101', email: 'wang.jing@aeiforo-cn.example', org: CN_ORG },
  li: { sub: '00000000-0000-0000-0000-0000000c0102', email: 'li.mingxuan@aeiforo-cn.example', org: CN_ORG },
  wu: { sub: '00000000-0000-0000-0000-0000000c0103', email: 'wu.min@aeiforo-cn.example', org: CN_ORG },
  chen: { sub: '00000000-0000-0000-0000-0000000c0104', email: 'chen.siyuan@aeiforo-cn.example', org: CN_ORG },
  lin: { sub: '00000000-0000-0000-0000-0000000c0108', email: 'lin.xiaotong@aeiforo-cn.example', org: CN_ORG },
  ma: { sub: '00000000-0000-0000-0000-0000000c0107', email: 'ma.xiaofeng@aeiforo-cn.example', org: CN_ORG },
  demoAdmin: { sub: '00000000-0000-0000-0000-000000000100', email: 'admin@aeiforo.com', org: DEMO_ORG },
}
const E = {
  base_zq: '00000000-0000-0000-0000-0000000ce022',
  base_hf: '00000000-0000-0000-0000-0000000ce023',
  sub_ess: '00000000-0000-0000-0000-0000000ce012',
}

type Q = (text: string, params?: unknown[]) => Promise<Array<Record<string, unknown>>>
let q: Q
let dbName = ''
let closeAll: () => Promise<void> = async () => {}
const tokens: Record<string, string> = {}

interface Res {
  statusCode: number
  body: unknown
}
function mkRes(): Res & VercelResponse {
  const r = {
    statusCode: 200,
    body: undefined as unknown,
    headers: {} as Record<string, string>,
    status(c: number) {
      r.statusCode = c
      return r
    },
    json(b: unknown) {
      r.body = b
      return r
    },
    send(b: unknown) {
      r.body = b
      return r
    },
    end(b?: unknown) {
      if (b !== undefined) r.body = b
      return r
    },
    setHeader(k: string, v: string) {
      r.headers[k.toLowerCase()] = v
    },
  }
  return r as unknown as Res & VercelResponse
}
async function call(
  route: 'org' | 'workflow' | 'cron',
  init: {
    method?: string
    as?: keyof typeof U
    query?: Record<string, string>
    body?: unknown
    headers?: Record<string, string>
  } = {},
): Promise<Res & { body: any }> {
  const mod =
    route === 'org'
      ? await import('../../../api/org')
      : route === 'workflow'
        ? await import('../../../api/workflow/index')
        : await import('../../../api/cron/escalate')
  const headers: Record<string, string> = { ...(init.headers ?? {}) }
  if (init.as) headers.authorization = `Bearer ${tokens[init.as]}`
  const req = {
    method: init.method ?? 'GET',
    query: init.query ?? {},
    body: init.body,
    headers,
    socket: { remoteAddress: '127.0.0.1' },
  }
  const res = mkRes()
  await mod.default(req as unknown as VercelRequest, res)
  return res as Res & { body: any }
}
const org = (as: keyof typeof U, body: Record<string, unknown>) => call('org', { method: 'POST', as, body })
const upd = (as: keyof typeof U, id: string, patch: Record<string, unknown>, expected_version?: number) =>
  org(as, { action: 'update-assignment', id, patch, ...(expected_version ? { expected_version } : {}) })
const one = async (text: string, params: unknown[] = []) => (await q(text, params))[0]
const version = async (id: string) =>
  Number((await one(`SELECT row_version FROM question_assignments WHERE id = $1`, [id])).row_version)
const idOf = async (email: string, code: string) =>
  String(
    (
      await one(
        `SELECT id FROM question_assignments WHERE assignee_email = $1 AND gri_code LIKE $2 ORDER BY gri_code LIMIT 1`,
        [email, code + '%'],
      )
    ).id,
  )

run('Collection workflow (real Postgres)', () => {
  beforeAll(async () => {
    const pg = (await import('pg')).default
    dbName = `nexus_e2_it_${Math.random().toString(36).slice(2, 10)}`
    const admin = new pg.Client({ connectionString: ADMIN_URL })
    await admin.connect()
    await admin.query(`CREATE DATABASE ${dbName}`)
    await admin.end()
    const u = new URL(ADMIN_URL!)
    u.pathname = `/${dbName}`
    process.env.DATABASE_URL = u.toString()
    process.env.JWT_SECRET = 'collection-test-secret-'.padEnd(64, 'x')
    process.env.MFA_ENC_KEY = 'collection-test-mfa-key-'.padEnd(64, 'y')
    process.env.CRON_SECRET = 'cron-test-secret'
    delete process.env.RESEND_API_KEY

    const { migrate } = await import('../../../db/migrate')
    await migrate(process.env.DATABASE_URL)
    const { getDb } = await import('../../../server/platform/db')
    const sql = getDb()
    const { seedReference } = await import('../../../db/seeds/reference/index')
    const { seedDemo } = await import('../../../db/seeds/demo/index')
    const quiet = console.log
    console.log = () => {}
    try {
      await seedReference(sql)
      await seedDemo(sql, { cn: true })
      await demoAsOrdinaryTenant(sql)
    } finally {
      console.log = quiet
    }
    q = (text, params = []) =>
      (sql as unknown as { query: (t: string, p: unknown[]) => Promise<Array<Record<string, unknown>>> }).query(
        text,
        params,
      )
    closeAll = async () => {
      await (sql as unknown as { end?: () => Promise<void> }).end?.()
    }
    const { signToken } = await import('../../../server/auth/tokens')
    for (const [k, v] of Object.entries(U))
      tokens[k] = await signToken({ sub: v.sub, org: v.org, email: v.email, org_region: 'us' })
  }, 180_000)

  afterAll(async () => {
    if (!dbName) return
    await closeAll()
    const pg = (await import('pg')).default
    const admin = new pg.Client({ connectionString: ADMIN_URL })
    await admin.connect()
    await admin.query(`DROP DATABASE IF EXISTS ${dbName} WITH (FORCE)`)
    await admin.end()
  })

  describe('M5 · entity scope', () => {
    it('a contributor sees only their own items; a reviewer only their subtree', async () => {
      const mine = await call('org', { as: 'lin', query: { view: 'my-assignments' } })
      expect(mine.statusCode).toBe(200)
      expect(mine.body.length).toBeGreaterThan(0)
      for (const a of mine.body) expect(a.assignee_email).toBe(U.lin.email)

      const wu = await call('org', { as: 'wu', query: { view: 'assignments' } })
      const li = await call('org', { as: 'li', query: { view: 'assignments' } })
      const wuEntities = new Set((wu.body as Array<{ entity_id: string }>).map((a) => a.entity_id))
      expect([...wuEntities].every((e) => e === E.base_zq || e === E.sub_ess)).toBe(true)
      expect((wu.body as Array<{ assignee_email: string }>).some((a) => a.assignee_email === U.lin.email)).toBe(true)
      expect((li.body as Array<{ assignee_email: string }>).some((a) => a.assignee_email === U.lin.email)).toBe(false)
      // The group office sees the whole tenant.
      const wang = await call('org', { as: 'wang', query: { view: 'assignments' } })
      expect(wang.body.length).toBeGreaterThan(wu.body.length + li.body.length)
    })

    it("another subtree's reviewer cannot decide; nobody can by-pass a named reviewer", async () => {
      const id = await idOf(U.lin.email, '305-2') // submitted, named reviewer 吴敏
      const li = await upd('li', id, { status: 'reviewed' })
      expect(li.statusCode).toBe(403)
      expect(li.body.code).toBe('not_assigned')
      // Even the org-wide approver cannot approve without the named review first.
      const skip = await upd('wang', id, { status: 'approved' })
      expect(skip.statusCode).toBe(409)
      expect(skip.body.code).toBe('illegal_transition')
    })

    it('without a named reviewer the reviewer must hold scope over the entity', async () => {
      const qi = await one(
        `SELECT id, gri_code, line_item FROM questionnaire_item WHERE framework_id = 'gri' AND gri_code LIKE '303-%' LIMIT 1`,
      )
      const created = await org('zhou', {
        action: 'add-assignment',
        framework_id: 'gri',
        question_id: qi.id,
        gri_code: qi.gri_code,
        line_item: qi.line_item,
        entity_id: E.base_hf,
        assignee_email: U.ma.email,
        assignee_name: '马晓峰',
        assignee_user_id: U.ma.sub,
      })
      expect(created.statusCode).toBe(201)
      const id = created.body.id as string
      expect(created.body.reviewer_user_id).toBeNull()
      const v = created.body.row_version as number
      expect((await upd('ma', id, { value: 12, status: 'submitted' }, v)).statusCode).toBe(200)
      const out = await upd('li', id, { status: 'reviewed' })
      expect(out.statusCode).toBe(403)
      expect(out.body.code).toBe('out_of_scope')
      expect((await upd('wang', id, { status: 'reviewed' })).statusCode).toBe(200)
    })
  })

  describe('M5 · optimistic edit-conflict check', () => {
    it('a stale version is refused with 409 and the current row; a missing one with 428', async () => {
      const id = await idOf(U.lin.email, '403-9')
      const v = await version(id)
      expect((await upd('lin', id, { value: 1.5 })).statusCode).toBe(428)
      const first = await upd('lin', id, { value: 1.5 }, v)
      expect(first.statusCode).toBe(200)
      expect(first.body.row_version).toBe(v + 1)
      const stale = await upd('lin', id, { value: 2.5 }, v)
      expect(stale.statusCode).toBe(409)
      expect(stale.body.code).toBe('edit_conflict')
      expect(Number(stale.body.current.value)).toBe(1.5)
      expect(Number((await one(`SELECT value FROM question_assignments WHERE id = $1`, [id])).value)).toBe(1.5)
    })
  })

  describe('M6 · RACI, departments and due dates', () => {
    it('routing must be four distinct eyes with the right rights', async () => {
      const id = await idOf(U.lin.email, '403-9')
      const self = await upd('zhou', id, { reviewer_user_id: U.lin.sub })
      expect(self.statusCode).toBe(422)
      expect(self.body.code).toBe('sod_violation')
      const same = await upd('zhou', id, { reviewer_user_id: U.wang.sub, approver_user_id: U.wang.sub })
      expect(same.statusCode).toBe(422)
      expect(same.body.code).toBe('routing_conflict')
      const noRights = await upd('zhou', id, { approver_user_id: U.chen.sub })
      expect(noRights.statusCode).toBe(422)
      expect(noRights.body.code).toBe('routing_permission')
      expect((await upd('lin', id, { owning_department: 'EHS' })).statusCode).toBe(403)
      const ok = await upd('zhou', id, { owning_department: '安全环保部' })
      expect(ok.statusCode).toBe(200)
      expect(ok.body.owning_department).toBe('安全环保部')
    })

    it('a new assignment defaults its due date to the period data cut-off', async () => {
      const period = await one(`SELECT id FROM reporting_periods WHERE org_id = $1 AND framework_id = 'gri'`, [CN_ORG])
      await q(`UPDATE reporting_periods SET data_cutoff = '2027-01-31' WHERE id = $1`, [period.id])
      const qi = await one(
        `SELECT id, gri_code, line_item FROM questionnaire_item WHERE framework_id = 'gri' AND gri_code LIKE '306-%' LIMIT 1`,
      )
      const created = await org('zhou', {
        action: 'add-assignment',
        framework_id: 'gri',
        question_id: qi.id,
        gri_code: qi.gri_code,
        line_item: qi.line_item,
        entity_id: E.base_zq,
        assignee_email: U.lin.email,
        assignee_user_id: U.lin.sub,
        reviewer_user_id: U.wu.sub,
        approver_user_id: U.wang.sub,
        owning_department: '安全环保部',
      })
      expect(created.statusCode).toBe(201)
      expect(String(created.body.due_date).slice(0, 10)).toBe('2027-01-31')
      expect(created.body).toMatchObject({
        reviewer_user_id: U.wu.sub,
        approver_user_id: U.wang.sub,
        owning_department: '安全环保部',
        period_id: period.id,
      })
    })
  })

  describe('M8 · one pipeline: submit → review → approve → cited approval', () => {
    let id = ''
    it('contributor submits; the named reviewer returns with a mandatory note; resubmit; review; approve', async () => {
      id = await idOf(U.lin.email, '403-9')
      let v = await version(id)
      // Evidence lands on the assignment and bumps its version.
      const ev = await call('workflow', {
        method: 'POST',
        as: 'lin',
        body: {
          action: 'upload-evidence',
          assignment_id: id,
          filename: '安全台账.pdf',
          file_type: 'application/pdf',
          content_base64: Buffer.from('%PDF-1').toString('base64'),
        },
      })
      expect(ev.statusCode).toBe(201)
      expect(ev.body.row_version).toBe(v + 1)
      v = ev.body.row_version
      expect((await call('workflow', { as: 'li', query: { view: 'evidence', assignment_id: id } })).statusCode).toBe(
        404,
      )
      expect((await call('workflow', { as: 'wu', query: { view: 'evidence', assignment_id: id } })).body).toHaveLength(
        1,
      )

      expect((await upd('lin', id, { value: 0.42, status: 'submitted' }, v)).statusCode).toBe(200)
      const noNote = await upd('wu', id, { status: 'rejected' })
      expect(noNote.statusCode).toBe(422)
      expect(noNote.body.code).toBe('reason_required')
      expect((await upd('wu', id, { status: 'rejected', comment: '请补充第三季度工时记录' })).statusCode).toBe(200)

      v = await version(id)
      expect((await upd('lin', id, { value: 0.38, status: 'submitted' }, v)).statusCode).toBe(200)
      // Four-eyes: the contributor can never decide on their own figure.
      expect((await upd('lin', id, { status: 'reviewed' })).statusCode).toBe(403)
      expect((await upd('wu', id, { status: 'reviewed' })).statusCode).toBe(200)
      const approved = await upd('wang', id, { status: 'approved' })
      expect(approved.statusCode).toBe(200)
      expect(approved.body.approval_id).toBeTruthy()

      const audit = await q(
        `SELECT details->>'kind' AS kind FROM audit_log WHERE resource_type = 'assignment' AND resource_id = $1 ORDER BY created_at`,
        [id],
      )
      expect(audit.map((a) => a.kind)).toEqual(
        expect.arrayContaining(['evidence', 'submit', 'reject', 'review', 'approve']),
      )
    })

    it('reports read the approved value with approval id, time and a verifiable content hash', async () => {
      const { getApprovedValue, computeApprovalHash, listApprovedValues } =
        await import('../../../server/collection/approvedValues')
      const { getDb } = await import('../../../server/platform/db')
      const row = await one(
        `SELECT questionnaire_item_id, entity_id, period_id FROM question_assignments WHERE id = $1`,
        [id],
      )
      const a = await getApprovedValue(getDb(), CN_ORG, {
        periodId: String(row.period_id),
        entityId: String(row.entity_id),
        questionId: String(row.questionnaire_item_id),
      })
      expect(a).toMatchObject({
        assignmentId: id,
        value: 0.38,
        valueText: '0.38',
        approvedBy: U.wang.sub,
        current: true,
      })
      expect(a!.contentHash).toMatch(/^sha256:[0-9a-f]{64}$/)
      expect(computeApprovalHash(a!)).toBe(a!.contentHash)
      const sqlHash = await one(
        `SELECT nexus_approval_hash(id, questionnaire_item_id, entity_id, period_id, value, unit, narrative_body, evidence_ids) AS h FROM question_assignments WHERE id = $1`,
        [id],
      )
      expect(sqlHash.h).toBe(a!.contentHash)
      const { computeApprovalHashBrowser } = await import('../../lib/approvalHash')
      expect(await computeApprovalHashBrowser(a!)).toBe(a!.contentHash)
      // Another tenant cannot see it.
      expect(
        await getApprovedValue(getDb(), DEMO_ORG, {
          periodId: String(row.period_id),
          entityId: String(row.entity_id),
          questionId: String(row.questionnaire_item_id),
        }),
      ).toBeNull()
      // HTTP view for the SPA.
      const http = await call('workflow', {
        as: 'wang',
        query: { view: 'approved-values', period_id: String(row.period_id), entity_id: String(row.entity_id) },
      })
      expect(http.statusCode).toBe(200)
      expect((http.body as Array<{ approvalId: string }>).map((x) => x.approvalId)).toContain(a!.approvalId)
      expect((await listApprovedValues(getDb(), CN_ORG, { periodId: String(row.period_id) })).length).toBeGreaterThan(1)
    })

    it('approved figures are frozen; reopening supersedes the approval (a citation goes stale)', async () => {
      const before = await call('workflow', { as: 'wang', query: { view: 'assignment-history', id } })
      const approvalId = (before.body.approvals as Array<{ current: boolean; approvalId: string }>).find(
        (x) => x.current,
      )!.approvalId
      expect((await upd('lin', id, { value: 1 }, await version(id))).statusCode).toBe(409)
      expect((await upd('wang', id, { status: 'in_progress', comment: '数据口径更正' })).statusCode).toBe(200)
      const cited = await call('workflow', { as: 'wang', query: { view: 'approval', id: approvalId } })
      expect(cited.body).toMatchObject({ current: false, supersededReason: '数据口径更正' })
      await expect(q(`UPDATE assignment_approvals SET value = 99 WHERE id = $1`, [approvalId])).rejects.toThrow(
        /immutable/,
      )
    })

    it('the retired data_value path answers 410 and writes nothing', async () => {
      const before = Number((await one(`SELECT count(*)::int AS n FROM data_value`)).n)
      for (const action of ['enter-value', 'submit', 'review', 'approve', 'publish']) {
        const r = await call('workflow', {
          method: 'POST',
          as: 'zhou',
          body: {
            action,
            reporting_year_id: '00000000-0000-0000-0000-000000000000',
            data_value_id: '00000000-0000-0000-0000-000000000000',
          },
        })
        expect(r.statusCode, action).toBe(410)
      }
      expect((await call('workflow', { as: 'zhou', query: { view: 'review-queue' } })).statusCode).toBe(410)
      expect(
        (await call('workflow', { method: 'POST', as: 'zhou', body: { action: 'connector-pull' } })).statusCode,
      ).toBe(400)
      expect(Number((await one(`SELECT count(*)::int AS n FROM data_value`)).n)).toBe(before)
    })

    it('an item in review or approved cannot be deleted', async () => {
      const sub = await idOf(U.chen.email, '302-1')
      const r = await org('zhou', { action: 'remove-assignment', id: sub })
      expect(r.statusCode).toBe(409)
      expect(r.body.code).toBe('in_workflow')
    })
  })

  describe('M6 · 催办 and the daily escalation job', () => {
    it('manual 催办 reaches the holder and is limited to once per 24 h', async () => {
      const id = await idOf(U.lin.email, '305-2') // submitted → the named reviewer holds it
      const first = await org('wang', { action: 'chase-assignment', id, note: '请今天完成审核' })
      expect(first.statusCode).toBe(200)
      expect(first.body.recipients).toEqual([U.wu.email])
      const again = await org('wang', { action: 'chase-assignment', id })
      expect(again.statusCode).toBe(429)
      expect(again.body.code).toBe('chase_too_soon')
      expect((await org('lin', { action: 'chase-assignment', id })).statusCode).toBe(403)
    })

    it('reminds, escalates and is idempotent per day', async () => {
      const { runEscalation, remindersFor } = await import('../../../server/collection/escalation')
      const { getDb } = await import('../../../server/platform/db')
      expect(remindersFor({ status: 'in_progress', days_overdue: -7, days_waiting: null })).toEqual(['due_soon_7'])
      expect(remindersFor({ status: 'rejected', days_overdue: 8, days_waiting: null })).toEqual([
        'overdue',
        'escalated_reviewer',
        'escalated_owner',
      ])
      expect(remindersFor({ status: 'submitted', days_overdue: 20, days_waiting: 3 })).toEqual(['review_pending'])

      const overdue = await idOf(U.chen.email, '305-1') // in_progress at 宜宾, named reviewer 李明轩
      await q(`UPDATE question_assignments SET due_date = DATE '2030-01-01' - 8 WHERE id = $1`, [overdue])
      const day = '2030-01-01'
      const r1 = await runEscalation(getDb(), { day })
      expect(r1.skipped).toBe(false)
      const rows1 = await q(
        `SELECT kind, recipient_email FROM assignment_reminders WHERE assignment_id = $1 ORDER BY kind`,
        [overdue],
      )
      expect(rows1).toEqual(
        expect.arrayContaining([
          { kind: 'overdue', recipient_email: U.chen.email },
          { kind: 'escalated_reviewer', recipient_email: U.li.email },
        ]),
      )
      expect(rows1.some((r) => r.kind === 'escalated_owner')).toBe(true)
      const total1 = Number((await one(`SELECT count(*)::int AS n FROM assignment_reminders`)).n)

      const r2 = await runEscalation(getDb(), { day })
      expect(r2.skipped).toBe(true)
      const r3 = await runEscalation(getDb(), { day, force: true })
      expect(r3.skipped).toBe(false)
      expect(Number((await one(`SELECT count(*)::int AS n FROM assignment_reminders`)).n)).toBe(total1)

      // Next day: the daily overdue reminder again (24 h later), escalations only once per due date.
      await q(`UPDATE assignment_reminders SET created_at = created_at - interval '25 hours' WHERE sent_on = $1`, [day])
      await runEscalation(getDb(), { day: '2030-01-02' })
      const kinds = (
        await q(`SELECT kind FROM assignment_reminders WHERE assignment_id = $1 AND sent_on = '2030-01-02'`, [overdue])
      ).map((r) => r.kind)
      expect(kinds).toContain('overdue')
      expect(kinds).not.toContain('escalated_reviewer')
    })

    it('the cron endpoint fails closed without the secret', async () => {
      expect((await call('cron', { headers: { authorization: 'Bearer nope' } })).statusCode).toBe(401)
      const ok = await call('cron', { headers: { authorization: 'Bearer cron-test-secret' } })
      expect(ok.statusCode).toBe(200)
      expect(ok.body.ok).toBe(true)
    })
  })
})
