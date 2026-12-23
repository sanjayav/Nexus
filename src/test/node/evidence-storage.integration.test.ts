/**
 * Evidence files with Supabase Storage and without it — real handlers
 * (api/workflow/index.ts) against a real Postgres, with Supabase Storage
 * replaced by an in-memory fake of its REST API (global fetch).
 *
 *   NEXUS_TEST_PG_URL=postgresql://<you>@localhost:5432/<any db> npm test
 *
 * Covers the direct (signed URL) upload, the inline upload, links and
 * downloads, removal, tenant and scope isolation, and the database fallback
 * with its download tickets.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { pgDescribe, demoAsOrdinaryTenant } from './pgHarness'
import { createHash } from 'node:crypto'
import type { VercelRequest, VercelResponse } from '@vercel/node'

const ADMIN_URL = process.env.NEXUS_TEST_PG_URL
const run = pgDescribe

const CN_ORG = '00000000-0000-0000-0000-0000000c0001'
const DEMO_ORG = '00000000-0000-0000-0000-000000000001'
const U = {
  lin: { sub: '00000000-0000-0000-0000-0000000c0108', email: 'lin.xiaotong@aeiforo-cn.example', org: CN_ORG },
  li: { sub: '00000000-0000-0000-0000-0000000c0102', email: 'li.mingxuan@aeiforo-cn.example', org: CN_ORG },
  zhou: { sub: '00000000-0000-0000-0000-0000000c0100', email: 'zhou.zhenhua@aeiforo-cn.example', org: CN_ORG },
  demoAdmin: { sub: '00000000-0000-0000-0000-000000000100', email: 'admin@aeiforo.com', org: DEMO_ORG },
}
const SUPABASE = 'https://abcdefghijklmnop.supabase.co'

// ── In-memory Supabase Storage ──────────────────────────────────────────────
const objects = new Map<string, { bytes: Buffer; type: string }>()
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
const notFound = () => json(400, { statusCode: '404', error: 'not_found', message: 'Object not found' })

async function fakeStorage(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const url = new URL(String(input))
  const method = init.method ?? 'GET'
  const headers = init.headers as Record<string, string>
  if (headers.apikey !== 'test-service-key')
    return json(403, { statusCode: '403', error: 'Unauthorized', message: 'bad key' })
  const p = decodeURIComponent(url.pathname.replace('/storage/v1', ''))
  let m: RegExpExecArray | null
  if (method === 'POST' && (m = /^\/object\/upload\/sign\/([^/]+)\/(.+)$/.exec(p))) {
    return json(200, { url: `/object/upload/sign/${m[1]}/${m[2]}?token=up-${m[2].split('/').pop()}` })
  }
  if (method === 'POST' && (m = /^\/object\/sign\/([^/]+)\/(.+)$/.exec(p))) {
    if (!objects.has(`${m[1]}/${m[2]}`)) return notFound()
    return json(200, { signedURL: `/object/sign/${m[1]}/${m[2]}?token=dl` })
  }
  if (method === 'POST' && (m = /^\/object\/([^/]+)\/(.+)$/.exec(p))) {
    const key = `${m[1]}/${m[2]}`
    if (objects.has(key))
      return json(400, { statusCode: '409', error: 'Duplicate', message: 'The resource already exists' })
    objects.set(key, { bytes: Buffer.from(init.body as Uint8Array), type: headers['content-type'] })
    return json(200, { Key: key })
  }
  if (method === 'GET' && (m = /^\/object\/([^/]+)\/(.+)$/.exec(p))) {
    const o = objects.get(`${m[1]}/${m[2]}`)
    return o ? new Response(new Uint8Array(o.bytes), { status: 200, headers: { 'content-type': o.type } }) : notFound()
  }
  if (method === 'DELETE' && (m = /^\/object\/([^/]+)$/.exec(p))) {
    const { prefixes } = JSON.parse(String(init.body)) as { prefixes: string[] }
    for (const k of prefixes) objects.delete(`${m[1]}/${k}`)
    return json(200, [])
  }
  return json(400, { statusCode: '400', error: 'unexpected', message: `${method} ${p}` })
}

/** What the browser does with the signed upload URL. */
function browserPut(uploadUrl: string, bytes: Buffer, type: string) {
  const p = decodeURIComponent(new URL(uploadUrl).pathname.replace('/storage/v1/object/upload/sign/', ''))
  objects.set(p, { bytes, type })
  return p
}

// ── Harness ─────────────────────────────────────────────────────────────────
type Q = (text: string, params?: unknown[]) => Promise<Array<Record<string, unknown>>>
let q: Q
let dbName = ''
let closeAll: () => Promise<void> = async () => {}
const tokens: Record<string, string> = {}
const realFetch = globalThis.fetch

interface Res {
  statusCode: number
  body: any
  headers: Record<string, string>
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
async function call(init: {
  method?: string
  as?: keyof typeof U
  query?: Record<string, string>
  body?: unknown
}): Promise<Res> {
  const mod = await import('../../../api/workflow/index')
  const headers: Record<string, string> = {}
  if (init.as) headers.authorization = `Bearer ${tokens[init.as]}`
  const req = {
    method: init.method ?? 'GET',
    url: '/api/workflow',
    query: init.query ?? {},
    body: init.body,
    headers,
    socket: { remoteAddress: '127.0.0.1' },
  }
  const res = mkRes()
  await mod.default(req as unknown as VercelRequest, res)
  return res
}
const post = (as: keyof typeof U, body: Record<string, unknown>) => call({ method: 'POST', as, body })
const one = async (text: string, params: unknown[] = []) => (await q(text, params))[0]
const editableOf = async (email: string) =>
  String(
    (
      await one(
        `SELECT id FROM question_assignments WHERE assignee_email = $1 AND status IN ('not_started', 'in_progress') ORDER BY gri_code, id LIMIT 1`,
        [email],
      )
    ).id,
  )
const useSupabase = (on: boolean) => {
  if (on) {
    process.env.SUPABASE_URL = SUPABASE
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-key'
  } else {
    delete process.env.SUPABASE_URL
    delete process.env.SUPABASE_SERVICE_ROLE_KEY
  }
}

run('Evidence storage (real Postgres, fake Supabase Storage)', () => {
  beforeAll(async () => {
    const pg = (await import('pg')).default
    dbName = `nexus_it_${Math.random().toString(36).slice(2, 10)}`
    const admin = new pg.Client({ connectionString: ADMIN_URL })
    await admin.connect()
    await admin.query(`CREATE DATABASE ${dbName}`)
    await admin.end()
    const u = new URL(ADMIN_URL!)
    u.pathname = `/${dbName}`
    process.env.DATABASE_URL = u.toString()
    process.env.JWT_SECRET = 'evidence-storage-test-secret-'.padEnd(64, 'x')
    process.env.MFA_ENC_KEY = 'evidence-storage-test-mfa-'.padEnd(64, 'y')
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
    q = (text, params = []) => sql.query(text, params) as unknown as Promise<Array<Record<string, unknown>>>
    closeAll = () => sql.end()
    const { signToken } = await import('../../../server/auth/tokens')
    for (const [k, v] of Object.entries(U))
      tokens[k] = await signToken({ sub: v.sub, org: v.org, email: v.email, org_region: 'us' })
    globalThis.fetch = fakeStorage as typeof fetch
  }, 180_000)

  afterAll(async () => {
    globalThis.fetch = realFetch
    useSupabase(false)
    if (!dbName) return
    await closeAll()
    const pg = (await import('pg')).default
    const admin = new pg.Client({ connectionString: ADMIN_URL })
    await admin.connect()
    await admin.query(`DROP DATABASE IF EXISTS ${dbName} WITH (FORCE)`)
    await admin.end()
  })

  describe('with Supabase Storage', () => {
    let assignmentId = ''
    let evidenceId = ''
    let objectKey = ''
    const csv = Buffer.from('月份,用电量(kWh)\n1,12000\n')

    beforeAll(async () => {
      useSupabase(true)
      assignmentId = await editableOf(U.lin.email)
    })

    it("issues a signed upload URL for one key under the caller's org and assignment", async () => {
      const r = await post('lin', {
        action: 'evidence-upload-url',
        assignment_id: assignmentId,
        filename: '电表读数.csv',
        file_type: '',
        file_size: csv.length,
      })
      expect(r.statusCode).toBe(200)
      expect(r.body).toMatchObject({ mode: 'direct', content_type: 'text/csv' })
      evidenceId = r.body.evidence_id
      expect(r.body.upload_url).toContain(
        `/storage/v1/object/upload/sign/evidence/org/${CN_ORG}/assignments/${assignmentId}/${evidenceId}`,
      )
      objectKey = browserPut(r.body.upload_url, csv, 'text/csv')
    })

    it('refuses types and sizes before signing anything', async () => {
      expect(
        (
          await post('lin', {
            action: 'evidence-upload-url',
            assignment_id: assignmentId,
            filename: 'x.html',
            file_type: 'text/html',
            file_size: 10,
          })
        ).statusCode,
      ).toBe(415)
      expect(
        (
          await post('lin', {
            action: 'evidence-upload-url',
            assignment_id: assignmentId,
            filename: 'x.pdf',
            file_type: 'application/pdf',
            file_size: 6 * 1024 * 1024,
          })
        ).statusCode,
      ).toBe(413)
    })

    it('another tenant cannot confirm the object (the assignment is not theirs)', async () => {
      const r = await post('demoAdmin', {
        action: 'confirm-evidence-upload',
        assignment_id: assignmentId,
        evidence_id: evidenceId,
        filename: 'x.csv',
      })
      expect(r.statusCode).toBe(404)
      expect(await one(`SELECT count(*)::int AS n FROM evidence WHERE id = $1`, [evidenceId])).toEqual({ n: 0 })
    })

    it("a colleague who can edit the item cannot record someone else's pending upload as theirs", async () => {
      const r = await post('zhou', {
        action: 'confirm-evidence-upload',
        assignment_id: assignmentId,
        evidence_id: evidenceId,
        filename: 'x.csv',
      })
      expect(r.statusCode).toBe(404)
      expect(r.body.code).toBe('upload_missing')
      expect(await one(`SELECT count(*)::int AS n FROM evidence WHERE id = $1`, [evidenceId])).toEqual({ n: 0 })
      expect(
        await one(`SELECT count(*)::int AS n FROM storage_upload_intents WHERE object_path LIKE $1`, [
          `%${evidenceId}`,
        ]),
      ).toEqual({ n: 1 })
    })

    it('confirming reads the object back, hashes it and records it without bytes in the row', async () => {
      const r = await post('lin', {
        action: 'confirm-evidence-upload',
        assignment_id: assignmentId,
        evidence_id: evidenceId,
        filename: '电表读数.csv',
      })
      expect(r.statusCode).toBe(201)
      const hash = '0x' + createHash('sha256').update(csv).digest('hex')
      expect(r.body).toMatchObject({
        id: evidenceId,
        filename: '电表读数.csv',
        file_type: 'text/csv',
        file_size: csv.length,
        file_hash: hash,
      })
      const row = await one(`SELECT storage_path, file_bytes, org_id FROM evidence WHERE id = $1`, [evidenceId])
      expect(row).toEqual({ storage_path: objectKey.replace(/^evidence\//, ''), file_bytes: null, org_id: CN_ORG })
      const a = await one(`SELECT evidence_ids FROM question_assignments WHERE id = $1`, [assignmentId])
      expect(a.evidence_ids).toContain(evidenceId)
      const audit = await one(
        `SELECT details FROM audit_log WHERE action = 'assignment.evidence_add' AND details->>'evidence_id' = $1`,
        [evidenceId],
      )
      expect(audit.details).toMatchObject({ storage: 'supabase', sha256: hash })
    })

    it('a second confirm of the same file is refused', async () => {
      const r = await post('lin', {
        action: 'confirm-evidence-upload',
        assignment_id: assignmentId,
        evidence_id: evidenceId,
        filename: 'again.csv',
      })
      expect(r.statusCode).toBe(409)
      expect(r.body.code).toBe('already_recorded')
    })

    it('a confirm with no uploaded object, or an oversized one, records nothing', async () => {
      const missing = '44444444-4444-4444-8444-444444444444'
      const r = await post('lin', {
        action: 'confirm-evidence-upload',
        assignment_id: assignmentId,
        evidence_id: missing,
        filename: 'x.csv',
      })
      expect(r.statusCode).toBe(404)
      expect(r.body.code).toBe('upload_missing')

      const plan = await post('lin', {
        action: 'evidence-upload-url',
        assignment_id: assignmentId,
        filename: 'big.pdf',
        file_type: 'application/pdf',
        file_size: 100,
      })
      const key = browserPut(plan.body.upload_url, Buffer.alloc(5 * 1024 * 1024 + 1, 1), 'application/pdf')
      const big = await post('lin', {
        action: 'confirm-evidence-upload',
        assignment_id: assignmentId,
        evidence_id: plan.body.evidence_id,
        filename: 'big.pdf',
      })
      expect(big.statusCode).toBe(413)
      expect(objects.has(key)).toBe(false)
      expect(await one(`SELECT count(*)::int AS n FROM evidence WHERE id = $1`, [plan.body.evidence_id])).toEqual({
        n: 0,
      })
    })

    it('links and downloads go through a 60-second signed URL, after the same scope checks', async () => {
      const link = await call({ as: 'lin', query: { view: 'evidence-link', evidence_id: evidenceId } })
      expect(link.statusCode).toBe(200)
      expect(link.body.expires_in).toBe(60)
      const u = new URL(link.body.url)
      expect(u.origin).toBe(SUPABASE)
      expect(u.searchParams.get('download')).toBe('电表读数.csv')

      const file = await call({ as: 'lin', query: { view: 'evidence-file', evidence_id: evidenceId } })
      expect(file.statusCode).toBe(302)
      expect(file.headers.location).toContain('/storage/v1/object/sign/evidence/')

      // A reviewer of a sibling subsidiary, and another tenant, see nothing.
      expect((await call({ as: 'li', query: { view: 'evidence-link', evidence_id: evidenceId } })).statusCode).toBe(404)
      expect(
        (await call({ as: 'demoAdmin', query: { view: 'evidence-link', evidence_id: evidenceId } })).statusCode,
      ).toBe(404)
      expect(
        (await call({ as: 'demoAdmin', query: { view: 'evidence-file', evidence_id: evidenceId } })).statusCode,
      ).toBe(404)
    })

    it('the inline upload also lands in the bucket, not the row', async () => {
      const pdf = Buffer.from('%PDF-1.7 inline')
      const r = await post('lin', {
        action: 'upload-evidence',
        assignment_id: assignmentId,
        filename: '电网电费单.pdf',
        file_type: 'application/pdf',
        content_base64: pdf.toString('base64'),
      })
      expect(r.statusCode).toBe(201)
      const row = await one(`SELECT storage_path, file_bytes FROM evidence WHERE id = $1`, [r.body.id])
      expect(row.file_bytes).toBeNull()
      expect(objects.get(`evidence/${row.storage_path}`)?.bytes.equals(pdf)).toBe(true)
    })

    it('removing evidence deletes the object too', async () => {
      expect(objects.has(objectKey)).toBe(true)
      const r = await post('lin', { action: 'remove-evidence', evidence_id: evidenceId })
      expect(r.statusCode).toBe(200)
      expect(objects.has(objectKey)).toBe(false)
    })
  })

  describe('without Supabase Storage (bytes in the database)', () => {
    let assignmentId = ''
    let evidenceId = ''
    const pdf = Buffer.from('%PDF-1.4 database')

    beforeAll(async () => {
      useSupabase(false)
      assignmentId = await editableOf(U.lin.email)
    })

    it('the upload plan says inline, and the inline upload keeps the bytes in the row', async () => {
      const plan = await post('lin', {
        action: 'evidence-upload-url',
        assignment_id: assignmentId,
        filename: 'a.pdf',
        file_type: 'application/pdf',
        file_size: pdf.length,
      })
      expect(plan.statusCode).toBe(200)
      expect(plan.body).toMatchObject({ mode: 'inline' })
      const r = await post('lin', {
        action: 'upload-evidence',
        assignment_id: assignmentId,
        filename: '台账.pdf',
        file_type: 'application/pdf',
        content_base64: pdf.toString('base64'),
      })
      expect(r.statusCode).toBe(201)
      evidenceId = r.body.id
      const row = await one(`SELECT storage_path, file_bytes FROM evidence WHERE id = $1`, [evidenceId])
      expect(row.storage_path).toBeNull()
      expect(Buffer.from(row.file_bytes as Buffer).equals(pdf)).toBe(true)
    })

    it('confirm-evidence-upload is unavailable without storage', async () => {
      const r = await post('lin', {
        action: 'confirm-evidence-upload',
        assignment_id: assignmentId,
        evidence_id: evidenceId,
        filename: 'x.pdf',
      })
      expect(r.statusCode).toBe(503)
      expect(r.body.code).toBe('storage_unavailable')
    })

    it('the link is a ticket for this one file and this user; it opens without a bearer', async () => {
      const link = await call({ as: 'lin', query: { view: 'evidence-link', evidence_id: evidenceId } })
      expect(link.statusCode).toBe(200)
      const u = new URL(link.body.url, 'http://app.test')
      expect(u.pathname).toBe('/api/workflow')
      const ticket = u.searchParams.get('ticket')!
      const opened = await call({ query: { view: 'evidence-file', evidence_id: evidenceId, ticket } })
      expect(opened.statusCode).toBe(200)
      expect(Buffer.from(opened.body).equals(pdf)).toBe(true)
      expect(opened.headers['cache-control']).toBe('private, no-store')

      // Bound to the evidence id: the same ticket opens nothing else.
      const other = '55555555-5555-4555-8555-555555555555'
      expect((await call({ query: { view: 'evidence-file', evidence_id: other, ticket } })).statusCode).toBe(401)
      // A session token is not a ticket.
      expect(
        (await call({ query: { view: 'evidence-file', evidence_id: evidenceId, ticket: tokens.lin } })).statusCode,
      ).toBe(401)
      // A deactivated account's tickets stop working.
      await q(`UPDATE users SET is_active = false WHERE id = $1`, [U.lin.sub])
      try {
        expect((await call({ query: { view: 'evidence-file', evidence_id: evidenceId, ticket } })).statusCode).toBe(401)
      } finally {
        await q(`UPDATE users SET is_active = true WHERE id = $1`, [U.lin.sub])
      }
    })

    it('a row that points at Supabase Storage fails closed on a deployment without it', async () => {
      await q(`UPDATE evidence SET file_bytes = NULL, storage_path = $2 WHERE id = $1`, [
        evidenceId,
        `org/${CN_ORG}/assignments/${assignmentId}/${evidenceId}`,
      ])
      const r = await call({ as: 'lin', query: { view: 'evidence-file', evidence_id: evidenceId } })
      expect(r.statusCode).toBe(503)
      expect(r.body.code).toBe('storage_unavailable')
    })
  })
})
