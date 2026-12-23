/**
 * Report lifecycle end to end on a real (throwaway) Postgres:
 *
 *   NEXUS_TEST_PG_URL=postgresql://<you>@localhost:5432/<any db> npm test
 *
 * Aeiforo (CN demo org): the report owner creates the cn-sse 2026 report → the
 * author writes sections citing approved values (an unapproved citation blocks
 * submit) → four-eyes finalise → a reopened / re-approved source goes stale →
 * read-through receipts → freeze (hashed candidate) → withdraw voids
 * signatures → re-freeze → sign → board resolution → lock → publish → verify,
 * then tampering with the stored snapshot makes verification fail.
 * Skipped locally when NEXUS_TEST_PG_URL is unset; fails on CI (pgHarness.ts).
 */
import { it, expect, beforeAll, afterAll } from 'vitest'
import { pgDescribe, demoAsOrdinaryTenant } from './pgHarness'
import type { VercelRequest, VercelResponse } from '@vercel/node'

const ADMIN_URL = process.env.NEXUS_TEST_PG_URL
const run = pgDescribe

const CN_ORG = '00000000-0000-0000-0000-0000000c0001'
const DEMO_ORG = '00000000-0000-0000-0000-000000000001'
const U = {
  owner: { sub: '00000000-0000-0000-0000-0000000c0201', email: 'zhang.lei@aeiforo-cn.example', org: CN_ORG },
  signer: { sub: '00000000-0000-0000-0000-0000000c0202', email: 'qian.hui@aeiforo-cn.example', org: CN_ORG },
  author: { sub: '00000000-0000-0000-0000-0000000c0203', email: 'he.yun@aeiforo-cn.example', org: CN_ORG },
  gso: { sub: '00000000-0000-0000-0000-0000000c0101', email: 'wang.jing@aeiforo-cn.example', org: CN_ORG },
  auditor: { sub: '00000000-0000-0000-0000-0000000c010a', email: 'huang.wei@aeiforo-cn.example', org: CN_ORG },
  contributor: { sub: '00000000-0000-0000-0000-0000000c0105', email: 'liu.yang@aeiforo-cn.example', org: CN_ORG },
  foreign: { sub: '00000000-0000-0000-0000-000000000100', email: 'admin@aeiforo.com', org: DEMO_ORG },
}
type Who = keyof typeof U

interface Res {
  statusCode: number
  body: unknown
  headers: Record<string, string>
}
const tokens: Partial<Record<Who, string>> = {}
let q: (text: string, params?: unknown[]) => Promise<Array<Record<string, unknown>>>
let dbName = ''
let closeAll: () => Promise<void> = async () => {}

async function call(init: {
  method?: 'GET' | 'POST'
  as?: Who
  query?: Record<string, string>
  body?: unknown
}): Promise<Res> {
  const mod = await import('../../../api/reports/index')
  const headers: Record<string, string> = {}
  if (init.as) headers.authorization = `Bearer ${tokens[init.as]}`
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
  const req = {
    method: init.method ?? 'GET',
    query: init.query ?? {},
    body: init.body,
    headers,
    socket: { remoteAddress: '127.0.0.1' },
  }
  await mod.default(req as unknown as VercelRequest, r as unknown as VercelResponse)
  return r
}
const get = (as: Who, query: Record<string, string>) => call({ as, query })
const post = (as: Who, body: Record<string, unknown>) => call({ method: 'POST', as, body })
const code = (r: Res) => (r.body as { code?: string }).code
const failed = (r: Res) => ((r.body as { failures?: Array<{ gate: string }> }).failures ?? []).map((f) => f.gate)
const one = async (text: string, params: unknown[] = []) => (await q(text, params))[0]

type Detail = {
  report: { id: string; state: string }
  sections: Array<{ id: string; key: string; status: string; stale: boolean; revision: number }>
  citations: Array<{ id: string; status: string; value: string | null }>
  versions: Array<{
    id: string
    label: string
    state: string
    contentHash: string
    signatures: Array<{ signerId: string; voided: boolean }>
  }>
  gates: { readingHash: string }
}
const detail = async (as: Who = 'owner') => (await get(as, { view: 'detail', id: reportId })).body as Detail
const sectionId = async (key: string) => (await detail()).sections.find((s) => s.key === key)!
const block = (text: string, cite?: string) => ({
  id: 'b1',
  type: 'p',
  runs: [{ t: 'text', text }, ...(cite ? [{ t: 'cite', id: cite }] : [])],
})

let reportId = ''
let approvedSource = '' // CN 305-2, approved (273,744)
let pendingSource = '' // CN 302-1, submitted — not approved
const C1 = '11111111-1111-4111-8111-000000000001'
const C2 = '11111111-1111-4111-8111-000000000002'

run('report lifecycle (real Postgres)', () => {
  beforeAll(async () => {
    const pg = (await import('pg')).default
    dbName = `nexus_it_rl_${Math.random().toString(36).slice(2, 10)}`
    const admin = new pg.Client({ connectionString: ADMIN_URL })
    await admin.connect()
    await admin.query(`CREATE DATABASE ${dbName}`)
    await admin.end()
    const u = new URL(ADMIN_URL!)
    u.pathname = `/${dbName}`
    process.env.DATABASE_URL = u.toString()
    process.env.JWT_SECRET = 'integration-test-secret-'.padEnd(64, 'x')
    process.env.MFA_ENC_KEY = 'integration-test-mfa-key-'.padEnd(64, 'y')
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
      tokens[k as Who] = await signToken({ sub: v.sub, org: v.org, email: v.email, org_region: 'us' })
    approvedSource = String(
      (
        await one(
          `SELECT id FROM question_assignments WHERE org_id = $1 AND gri_code = '305-2' AND status = 'approved' LIMIT 1`,
          [CN_ORG],
        )
      ).id,
    )
    pendingSource = String(
      (
        await one(
          `SELECT id FROM question_assignments WHERE org_id = $1 AND gri_code = '302-1' AND status = 'submitted' LIMIT 1`,
          [CN_ORG],
        )
      ).id,
    )
  })

  afterAll(async () => {
    if (!dbName) return
    await closeAll()
    const pg = (await import('pg')).default
    const admin = new pg.Client({ connectionString: ADMIN_URL })
    await admin.connect()
    await admin.query(`DROP DATABASE IF EXISTS ${dbName} WITH (FORCE)`)
    await admin.end()
  })

  it('creates the report: permissions, eligibility and one report per period', async () => {
    const period = String(
      (
        await one(`SELECT id FROM reporting_periods WHERE org_id = $1 AND framework_id = 'cn-sse' AND year = 2026`, [
          CN_ORG,
        ])
      ).id,
    )
    expect((await post('author', { action: 'create', period_id: period })).statusCode).toBe(403)
    expect(code(await post('owner', { action: 'create', period_id: period, signatory_ids: [U.owner.sub] }))).toBe(
      'signatory_not_eligible',
    )
    expect(code(await post('owner', { action: 'create', period_id: period, signatory_ids: [U.author.sub] }))).toBe(
      'signatory_not_eligible',
    )
    const r = await post('owner', {
      action: 'create',
      period_id: period,
      signatory_ids: [U.signer.sub],
      section_keys: [],
    })
    expect(r.statusCode).toBe(201)
    reportId = (r.body as { id: string }).id
    expect(code(await post('owner', { action: 'create', period_id: period }))).toBe('report_exists')
    const d = await detail()
    expect(d.report.state).toBe('drafting')
    expect(d.sections.map((s) => s.key)).toEqual(['about', 'materiality', 'climate'])
    expect(await one(`SELECT title, language FROM reports WHERE id = $1`, [reportId])).toMatchObject({
      title: '2026 年度可持续发展报告',
      language: 'zh',
    })
    // Readers without draft access cannot see a report being written; other tenants never can.
    expect((await get('auditor', { view: 'detail', id: reportId })).statusCode).toBe(404)
    expect((await get('foreign', { view: 'detail', id: reportId })).statusCode).toBe(404)
  })

  it('assigns sections (reviewer ≠ owner; owner must be able to author)', async () => {
    const climate = await sectionId('climate')
    expect(
      code(
        await post('owner', {
          action: 'assign-section',
          section_id: climate.id,
          owner_id: U.author.sub,
          reviewer_id: U.author.sub,
          due_date: null,
        }),
      ),
    ).toBe('reviewer_is_owner')
    expect(
      code(
        await post('owner', {
          action: 'assign-section',
          section_id: climate.id,
          owner_id: U.contributor.sub,
          reviewer_id: null,
          due_date: null,
        }),
      ),
    ).toBe('owner_not_eligible')
    expect(
      (
        await post('author', {
          action: 'assign-section',
          section_id: climate.id,
          owner_id: U.author.sub,
          reviewer_id: null,
          due_date: null,
        })
      ).statusCode,
    ).toBe(403)
    for (const key of ['climate', 'materiality']) {
      const s = await sectionId(key)
      expect(
        (
          await post('owner', {
            action: 'assign-section',
            section_id: s.id,
            owner_id: U.author.sub,
            reviewer_id: U.owner.sub,
            due_date: '2027-03-15',
          })
        ).statusCode,
      ).toBe(200)
    }
    const about = await sectionId('about')
    expect(
      (
        await post('owner', {
          action: 'assign-section',
          section_id: about.id,
          owner_id: U.owner.sub,
          reviewer_id: U.gso.sub,
          due_date: null,
        })
      ).statusCode,
    ).toBe(200)
  })

  it('writes with citations: lease, revision conflict, unapproved citation blocks submit', async () => {
    const climate = await sectionId('climate')
    const sources = (await get('author', { view: 'sources', id: reportId, section_key: 'climate' })).body as Array<{
      assignmentId: string
      approved: boolean
      suggested: boolean
    }>
    expect(sources.find((s) => s.assignmentId === approvedSource)).toMatchObject({ approved: true, suggested: true })
    expect(sources.find((s) => s.assignmentId === pendingSource)).toMatchObject({ approved: false })

    expect((await post('author', { action: 'acquire-lock', section_id: climate.id })).statusCode).toBe(200)
    // One author at a time: the report owner cannot save over the author's lease.
    expect(
      (await post('owner', { action: 'save-section', section_id: climate.id, base_revision: 0, blocks: [block('x')] }))
        .statusCode,
    ).toBe(423)
    const saved = await post('author', {
      action: 'save-section',
      section_id: climate.id,
      base_revision: 0,
      blocks: [
        {
          id: 'b1',
          type: 'p',
          runs: [
            { t: 'text', text: '范围二排放为 ' },
            { t: 'cite', id: C1 },
            { t: 'text', text: '，用电量为 ' },
            { t: 'cite', id: C2 },
            { t: 'text', text: '。' },
          ],
        },
      ],
      new_citations: [
        { id: C1, assignment_id: approvedSource },
        { id: C2, assignment_id: pendingSource },
      ],
    })
    expect(saved.statusCode).toBe(200)
    expect(
      code(
        await post('author', {
          action: 'save-section',
          section_id: climate.id,
          base_revision: 0,
          blocks: [block('stale base')],
        }),
      ),
    ).toBe('conflict')
    expect(
      code(
        await post('author', {
          action: 'save-section',
          section_id: climate.id,
          base_revision: 1,
          blocks: [{ id: 'b', type: 'p', runs: [{ t: 'cite', id: '22222222-2222-4222-8222-222222222222' }] }],
        }),
      ),
    ).toBe('unknown_citation')

    let d = await detail('author')
    expect(d.citations.find((c) => c.id === C1)).toMatchObject({ status: 'ok', value: '273744' })
    expect(d.citations.find((c) => c.id === C2)).toMatchObject({ status: 'unapproved', value: null })
    const refused = await post('author', { action: 'submit-section', section_id: climate.id })
    expect(refused.statusCode).toBe(422)
    expect(failed(refused)).toEqual(['S1'])

    expect(
      (
        await post('author', {
          action: 'save-section',
          section_id: climate.id,
          base_revision: 1,
          blocks: [block('范围二排放为 ', C1)],
        })
      ).statusCode,
    ).toBe(200)
    expect((await post('author', { action: 'submit-section', section_id: climate.id })).statusCode).toBe(200)
    d = await detail('author')
    expect(d.citations.map((c) => c.id)).toEqual([C1]) // the dropped citation row is gone
    expect(d.sections.find((s) => s.key === 'climate')!.status).toBe('in_review')
    // Read-only once submitted.
    expect(
      code(
        await post('author', {
          action: 'save-section',
          section_id: climate.id,
          base_revision: 2,
          blocks: [block('x')],
        }),
      ),
    ).toBe('not_editable')

    const mat = await sectionId('materiality')
    expect(
      (
        await post('author', {
          action: 'save-section',
          section_id: mat.id,
          base_revision: 0,
          blocks: [block('采用双重重要性评估方法识别实质性议题。')],
        })
      ).statusCode,
    ).toBe(200)
    expect((await post('author', { action: 'submit-section', section_id: mat.id })).statusCode).toBe(200)
    const about = await sectionId('about')
    expect(
      (
        await post('owner', {
          action: 'save-section',
          section_id: about.id,
          base_revision: 0,
          blocks: [block('本报告涵盖 Aeiforo（中国）控股集团 2026 年度。')],
        })
      ).statusCode,
    ).toBe(200)
    expect((await post('owner', { action: 'submit-section', section_id: about.id })).statusCode).toBe(200)
  })

  it('finalises with four-eyes', async () => {
    const climate = await sectionId('climate')
    expect((await post('author', { action: 'finalise-section', section_id: climate.id })).statusCode).toBe(403)
    expect(code(await post('owner', { action: 'return-section', section_id: climate.id, note: '' }))).toBe(
      'reason_required',
    )
    const about = await sectionId('about')
    const self = await post('owner', { action: 'finalise-section', section_id: about.id })
    expect(failed(self)).toEqual(['S7'])
    expect((await post('gso', { action: 'finalise-section', section_id: about.id })).statusCode).toBe(200)
    for (const key of ['climate', 'materiality']) {
      expect(
        (await post('owner', { action: 'finalise-section', section_id: (await sectionId(key)).id })).statusCode,
      ).toBe(200)
    }
    expect((await detail()).sections.every((s) => s.status === 'final')).toBe(true)
  })

  it('flags a reopened source stale, demotes the section, and re-reviews after accept-new-value', async () => {
    // The collection workflow reopens the approved value (assignment_approvals contract: superseded).
    await q(
      `UPDATE assignment_approvals SET superseded_at = now(), superseded_reason = 'it' WHERE assignment_id = $1 AND superseded_at IS NULL`,
      [approvedSource],
    )
    await q(`UPDATE question_assignments SET status = 'in_progress' WHERE id = $1`, [approvedSource])
    let d = await detail()
    const climate = d.sections.find((s) => s.key === 'climate')!
    expect(climate).toMatchObject({ status: 'in_review', stale: true })
    expect(d.citations[0].status).toBe('reopened')
    expect(
      await one(`SELECT count(*)::int AS n FROM audit_log WHERE resource_id = $1 AND action = 'report.section_stale'`, [
        reportId,
      ]),
    ).toMatchObject({ n: 1 })

    // Re-approved with a different value → "changed"; the author accepts it, a reviewer finalises again.
    await q(`UPDATE question_assignments SET status = 'approved', value = 280000 WHERE id = $1`, [approvedSource])
    const { backfillApprovals } = await import('../../../server/collection/approvedValues')
    const { getDb } = await import('../../../server/platform/db')
    await backfillApprovals(getDb(), CN_ORG)
    d = await detail()
    expect(d.citations[0].status).toBe('changed')
    expect(failed(await post('owner', { action: 'finalise-section', section_id: climate.id }))).toEqual(['S6'])
    expect((await post('author', { action: 'accept-value', citation_id: C1 })).statusCode).toBe(200)
    d = await detail()
    expect(d.citations[0]).toMatchObject({ status: 'ok', value: '280000' })
    expect((await post('owner', { action: 'finalise-section', section_id: climate.id })).statusCode).toBe(200)
  })

  it('read-through receipts, then freeze into a hashed candidate', async () => {
    expect((await post('owner', { action: 'start-read-through', id: reportId })).statusCode).toBe(200)
    expect(failed(await post('owner', { action: 'freeze', id: reportId }))).toEqual(['R6'])
    const { readingHash } = (await detail()).gates
    expect(code(await post('author', { action: 'mark-read', id: reportId, reading_hash: 'f'.repeat(64) }))).toBe(
      'content_changed',
    )
    for (const who of ['owner', 'author'] as const)
      expect((await post(who, { action: 'mark-read', id: reportId, reading_hash: readingHash })).statusCode).toBe(200)
    const frozen = await post('owner', { action: 'freeze', id: reportId })
    expect(frozen.statusCode).toBe(201)
    expect(frozen.body).toMatchObject({ label: 'v1.0-rc1' })
    const d = await detail()
    expect(d.report.state).toBe('pending_signoff')
    expect(d.versions[0].contentHash).toMatch(/^[0-9a-f]{64}$/)
    // Frozen: nothing can be edited.
    const climate = d.sections.find((s) => s.key === 'climate')!
    expect((await post('author', { action: 'acquire-lock', section_id: climate.id })).statusCode).toBe(409)
    // The auditor may now read the frozen candidate.
    expect((await get('auditor', { view: 'detail', id: reportId })).statusCode).toBe(200)
  })

  it('withdraw voids signatures; a new candidate needs every signature again', async () => {
    let d = await detail()
    const rc1 = d.versions[0]
    expect(
      (await post('owner', { action: 'sign', id: reportId, version_id: rc1.id, content_hash: rc1.contentHash }))
        .statusCode,
    ).toBe(403)
    expect(
      failed(await post('signer', { action: 'sign', id: reportId, version_id: rc1.id, content_hash: 'a'.repeat(64) })),
    ).toEqual(['hash_mismatch'])
    expect(
      (await post('signer', { action: 'sign', id: reportId, version_id: rc1.id, content_hash: rc1.contentHash }))
        .statusCode,
    ).toBe(201)
    expect(code(await post('owner', { action: 'withdraw', id: reportId, reason: '' }))).toBe('reason_required')
    expect((await post('owner', { action: 'withdraw', id: reportId, reason: '董事会要求补充说明' })).statusCode).toBe(
      200,
    )
    d = await detail()
    expect(d.report.state).toBe('in_review')
    expect(d.versions.find((v) => v.id === rc1.id)).toMatchObject({
      state: 'withdrawn',
      signatures: [expect.objectContaining({ voided: true })],
    })
    const rc2 = await post('owner', { action: 'freeze', id: reportId })
    expect(rc2.body).toMatchObject({ label: 'v1.0-rc2', contentHash: rc1.contentHash })
    expect(failed(await post('owner', { action: 'lock', id: reportId }))).toEqual(['L1', 'L3'])
  })

  it('board resolution, lock and publish (P3 enforced)', async () => {
    let d = await detail()
    const v = d.versions.find((x) => x.state === 'candidate')!
    expect(
      (await post('signer', { action: 'sign', id: reportId, version_id: v.id, content_hash: v.contentHash }))
        .statusCode,
    ).toBe(201)
    const { civilDate } = await import('../../../shared/reports/lifecycle')
    const today = civilDate(new Date(), 'Asia/Shanghai')
    const future = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10)
    expect(
      code(
        await post('signer', {
          action: 'record-resolution',
          id: reportId,
          version_id: v.id,
          meeting_date: future,
          resolution_no: '2027-05',
        }),
      ),
    ).toBe('invalid_resolution')
    expect(
      code(
        await post('signer', {
          action: 'record-resolution',
          id: reportId,
          version_id: v.id,
          meeting_date: '2020-01-01',
          resolution_no: '2027-05',
        }),
      ),
    ).toBe('invalid_resolution')
    expect(
      (
        await post('signer', {
          action: 'record-resolution',
          id: reportId,
          version_id: v.id,
          meeting_date: today,
          resolution_no: '第五届董事会第十次会议决议',
        })
      ).statusCode,
    ).toBe(200)
    expect((await post('author', { action: 'lock', id: reportId })).statusCode).toBe(403)
    expect((await post('owner', { action: 'lock', id: reportId })).body).toMatchObject({ label: 'v1.0' })

    await q(`UPDATE reports SET annual_report_date = $2 WHERE id = $1`, [reportId, future])
    expect(failed(await post('owner', { action: 'publish', id: reportId }))).toEqual(['P3'])
    await q(`UPDATE reports SET annual_report_date = NULL WHERE id = $1`, [reportId])
    expect((await post('author', { action: 'publish', id: reportId })).statusCode).toBe(403)
    const pub = await post('owner', { action: 'publish', id: reportId, base_url: 'http://localhost:5203' })
    expect(pub.statusCode).toBe(201)
    d = await detail()
    expect(d.report.state).toBe('published')
    expect(d.versions.find((x) => x.id === v.id)).toMatchObject({ state: 'published', label: 'v1.0' })
    const { verificationToken, artifactId, pdfSha256 } = pub.body as {
      verificationToken: string
      artifactId: string
      pdfSha256: string
    }

    const pdf = await get('owner', { view: 'artifact-pdf', id: artifactId })
    expect(pdf.headers['content-type']).toBe('application/pdf')
    expect(pdf.headers['x-report-sha256']).toBe(pdfSha256)
    const docx = await get('owner', { view: 'artifact-docx', id: artifactId })
    expect(docx.statusCode).toBe(200)
    expect((await get('foreign', { view: 'artifact-pdf', id: artifactId })).statusCode).toBe(404)

    const ok = await call({ query: { view: 'verify', token: verificationToken } })
    expect(ok.body).toMatchObject({ verified: true, report: { label: 'v1.0', contentHash: v.contentHash } })
    expect((ok.body as { checks: Array<{ ok: boolean }> }).checks.every((c) => c.ok)).toBe(true)

    // Tamper with the frozen figure → the recomputed hash no longer matches.
    await q(
      `UPDATE report_versions SET snapshot = jsonb_set(snapshot, '{citations,0,value}', '"999999"') WHERE id = $1`,
      [v.id],
    )
    const bad = await call({ query: { view: 'verify', token: verificationToken } })
    expect(bad.body).toMatchObject({ verified: false })
    expect(
      (bad.body as { checks: Array<{ key: string; ok: boolean }> }).checks.find((c) => c.key === 'content'),
    ).toMatchObject({ ok: false })
    // A tampered PDF fails too.
    await q(
      `UPDATE report_versions SET snapshot = jsonb_set(snapshot, '{citations,0,value}', '"280000"') WHERE id = $1`,
      [v.id],
    )
    expect(
      ((await call({ query: { view: 'verify', token: verificationToken } })).body as { verified: boolean }).verified,
    ).toBe(true)
    await q(`UPDATE report_artifacts SET pdf_content = pdf_content || '\\x00'::bytea WHERE id = $1`, [artifactId])
    const badPdf = await call({ query: { view: 'verify', token: verificationToken } })
    expect(
      (badPdf.body as { checks: Array<{ key: string; ok: boolean }> }).checks.find((c) => c.key === 'pdf'),
    ).toMatchObject({ ok: false })
  }, 120_000)

  it('serves and verifies a published PDF held in Supabase Storage (fake Storage API)', async () => {
    const ra = await one(
      `SELECT id, verification_token, pdf_sha256 FROM report_artifacts WHERE report_id = $1 ORDER BY published_at DESC LIMIT 1`,
      [reportId],
    )
    // Undo the previous test's tampering, then move the bytes out of the row the way a storage-backed publish stores them.
    await q(
      `UPDATE report_artifacts SET pdf_content = substring(pdf_content FROM 1 FOR length(pdf_content) - 1) WHERE id = $1`,
      [ra.id],
    )
    const row = await one(`SELECT pdf_content FROM report_artifacts WHERE id = $1`, [ra.id])
    const key = `org/${CN_ORG}/reports/${ra.id}.pdf`
    const objects = new Map<string, Buffer>([[`report-artifacts/${key}`, Buffer.from(row.pdf_content as Buffer)]])
    await q(`UPDATE report_artifacts SET pdf_content = NULL, pdf_storage_path = $2 WHERE id = $1`, [ra.id, key])

    const realFetch = globalThis.fetch
    globalThis.fetch = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
      const path = decodeURIComponent(new URL(String(input)).pathname.replace('/storage/v1/object/', ''))
      const hit = (init.method ?? 'GET') === 'GET' ? objects.get(path) : undefined
      return hit
        ? new Response(new Uint8Array(hit), { status: 200, headers: { 'content-type': 'application/pdf' } })
        : new Response(JSON.stringify({ statusCode: '404', error: 'not_found', message: 'Object not found' }), {
            status: 400,
          })
    }) as typeof fetch
    process.env.SUPABASE_URL = 'https://abcdefghijklmnop.supabase.co'
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-key'
    try {
      const pdf = await get('owner', { view: 'artifact-pdf', id: String(ra.id) })
      expect(pdf.statusCode).toBe(200)
      expect(pdf.headers['x-report-sha256']).toBe(ra.pdf_sha256)
      expect(Buffer.from(pdf.body as Buffer).equals(objects.get(`report-artifacts/${key}`)!)).toBe(true)
      expect((await get('foreign', { view: 'artifact-pdf', id: String(ra.id) })).statusCode).toBe(404)

      const ok = await call({ query: { view: 'verify', token: String(ra.verification_token) } })
      expect(
        (ok.body as { checks: Array<{ key: string; ok: boolean }> }).checks.find((c) => c.key === 'pdf'),
      ).toMatchObject({ ok: true })
      // A changed object fails the PDF check exactly like a changed row.
      objects.set(`report-artifacts/${key}`, Buffer.concat([objects.get(`report-artifacts/${key}`)!, Buffer.from([0])]))
      const bad = await call({ query: { view: 'verify', token: String(ra.verification_token) } })
      expect(
        (bad.body as { checks: Array<{ key: string; ok: boolean }> }).checks.find((c) => c.key === 'pdf'),
      ).toMatchObject({ ok: false })

      // Without Storage configured, a storage-held PDF is a 503, never an empty file.
      delete process.env.SUPABASE_URL
      delete process.env.SUPABASE_SERVICE_ROLE_KEY
      const off = await get('owner', { view: 'artifact-pdf', id: String(ra.id) })
      expect(off.statusCode).toBe(503)
      expect(code(off)).toBe('storage_unavailable')
    } finally {
      globalThis.fetch = realFetch
      delete process.env.SUPABASE_URL
      delete process.env.SUPABASE_SERVICE_ROLE_KEY
    }
  })

  it('lists citations of a value for the collection workflow (impact)', async () => {
    const r = await get('gso', { view: 'impact', assignment_id: approvedSource })
    expect((r.body as { citations: Array<{ reportId: string; sectionNumber: string }> }).citations).toEqual(
      expect.arrayContaining([expect.objectContaining({ reportId, sectionNumber: '5.1' })]),
    )
  })

  it('writes an audit row inside every mutation and chain records for milestones', async () => {
    const actions = (await q(`SELECT action FROM audit_log WHERE resource_id = $1`, [reportId])).map((r) => r.action)
    for (const a of [
      'report.created',
      'report.section_submitted',
      'report.section_finalised',
      'report.frozen',
      'report.signed',
      'report.candidate_withdrawn',
      'report.board_resolution_recorded',
      'report.locked',
      'report.published',
    ]) {
      expect(actions).toContain(a)
    }
    const chain = (
      await q(`SELECT record_type FROM blockchain_records WHERE org_id = $1 AND record_type LIKE 'report_%'`, [CN_ORG])
    ).map((r) => r.record_type)
    expect(chain).toEqual(
      expect.arrayContaining([
        'report_frozen',
        'report_signed',
        'report_withdrawn',
        'report_locked',
        'report_published',
      ]),
    )
  })
})
