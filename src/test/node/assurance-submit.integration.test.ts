/**
 * The assurance provider's public statement upload (POST /api/org
 * {action: 'submit-assurance-statement'}) — the real route against a real
 * Postgres; Supabase Storage replaced by an in-memory fake of its REST API.
 *
 *   NEXUS_TEST_PG_URL=postgresql://<you>@localhost:5432/<any db> npm run test:pg
 *
 * Covers the 10 MB cap, the PDF check, the per-IP and per-link rate limits,
 * the one-shot token, where the bytes go (database BYTEA without Supabase
 * Storage, report-artifacts/org/<org>/assurance/… with it), and the direct
 * upload (assurance-statement-upload-url → PUT to the signed URL → submit with
 * statement_upload_id) that keeps the PDF out of the API request body.
 */
import { it, expect, beforeAll, afterAll, vi } from 'vitest'
import { pgDescribe, demoAsOrdinaryTenant } from './pgHarness'
import { createHash, randomUUID } from 'node:crypto'
import type { VercelRequest, VercelResponse } from '@vercel/node'

const ADMIN_URL = process.env.NEXUS_TEST_PG_URL
const run = pgDescribe

const CN_ORG = '00000000-0000-0000-0000-0000000c0001'
const SUPABASE = 'https://abcdefghijklmnop.supabase.co'
const MAX = 10 * 1024 * 1024

// ── In-memory Supabase Storage (create / read / delete / signed upload) ─────
const objects = new Map<string, Buffer>()
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
async function fakeStorage(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)
  const method = init.method ?? 'GET'
  const p = decodeURIComponent(url.pathname.replace('/storage/v1', ''))
  let m: RegExpExecArray | null
  if (method === 'POST' && (m = /^\/object\/upload\/sign\/([^/]+)\/(.+)$/.exec(p))) {
    return json(200, { url: `/object/upload/sign/${m[1]}/${m[2]}?token=up` })
  }
  if (method === 'GET' && (m = /^\/object\/([^/]+)\/(.+)$/.exec(p))) {
    const o = objects.get(`${m[1]}/${m[2]}`)
    return o
      ? new Response(new Uint8Array(o), { status: 200, headers: { 'content-type': 'application/pdf' } })
      : json(400, { statusCode: '404', error: 'not_found', message: 'Object not found' })
  }
  if (method === 'POST' && (m = /^\/object\/([^/]+)\/(.+)$/.exec(p))) {
    const key = `${m[1]}/${m[2]}`
    if (objects.has(key)) return json(400, { statusCode: '409', error: 'Duplicate', message: 'exists' })
    objects.set(key, Buffer.from(init.body as Uint8Array))
    return json(200, { Key: key })
  }
  if (method === 'DELETE' && (m = /^\/object\/([^/]+)$/.exec(p))) {
    const { prefixes } = JSON.parse(init.body as string) as { prefixes: string[] }
    for (const k of prefixes) objects.delete(`${m[1]}/${k}`)
    return json(200, [])
  }
  return json(400, { statusCode: '400', error: 'unexpected', message: `${method} ${p}` })
}

/** What the auditor's browser does with the signed upload URL. */
function browserPut(uploadUrl: string, bytes: Buffer): string {
  const key = decodeURIComponent(new URL(uploadUrl).pathname.replace('/storage/v1/object/upload/sign/', ''))
  objects.set(key, bytes)
  return key
}

// ── Harness ─────────────────────────────────────────────────────────────────
type Q = (text: string, params?: unknown[]) => Promise<Array<Record<string, unknown>>>
let q: Q
let dbName = ''
let closeAll: () => Promise<void> = async () => {}
const realFetch = globalThis.fetch
let periodId = ''
let requesterId = ''
let ipSeq = 0

interface Res {
  statusCode: number
  body: any // eslint-disable-line @typescript-eslint/no-explicit-any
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
/** A fresh client address per call unless one is given (the per-IP limit is tested on purpose). */
async function submit(body: Record<string, unknown>, ip = `10.0.0.${++ipSeq}`): Promise<Res> {
  return post({ action: 'submit-assurance-statement', ...body }, ip)
}
async function post(body: Record<string, unknown>, ip = `10.0.0.${++ipSeq}`): Promise<Res> {
  const mod = await import('../../../api/org')
  const req = { method: 'POST', url: '/api/org', query: {}, body, headers: {}, socket: { remoteAddress: ip } }
  const res = mkRes()
  await mod.default(req as unknown as VercelRequest, res)
  return res
}
const one = async (text: string, params: unknown[] = []) => (await q(text, params))[0]
async function newRequest(): Promise<{ id: string; token: string }> {
  const token = randomUUID()
  const row = await one(
    `INSERT INTO assurance_requests (org_id, period_id, requested_by, auditor_email, auditor_firm, upload_token)
     VALUES ($1, $2, $3, 'auditor@firm.example', '某会计师事务所', $4) RETURNING id`,
    [CN_ORG, periodId, requesterId, token],
  )
  return { id: String(row.id), token }
}
const pdf = (extra = 'statement') => Buffer.from(`%PDF-1.7\n${extra}\n%%EOF\n`)
const fields = { signed_by: '张会计', opinion_type: 'limited' as const }
const useSupabase = (on: boolean) => {
  if (on) {
    process.env.SUPABASE_URL = SUPABASE
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-key'
  } else {
    delete process.env.SUPABASE_URL
    delete process.env.SUPABASE_SERVICE_ROLE_KEY
  }
}

run('Assurance statement upload (real Postgres)', () => {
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
    process.env.JWT_SECRET = 'assurance-submit-test-secret-'.padEnd(64, 'x')
    process.env.MFA_ENC_KEY = 'assurance-submit-test-mfa-'.padEnd(64, 'y')
    delete process.env.RESEND_API_KEY
    useSupabase(false)

    const { migrate } = await import('../../../db/migrate')
    await migrate(process.env.DATABASE_URL)
    const { getDb } = await import('../../../server/platform/db')
    const sql = getDb()
    const { seedReference } = await import('../../../db/seeds/reference/index')
    const { seedDemo } = await import('../../../db/seeds/demo/index')
    const quiet = vi.spyOn(console, 'log').mockImplementation(() => undefined)
    try {
      await seedReference(sql)
      await seedDemo(sql, { cn: true })
      await demoAsOrdinaryTenant(sql)
    } finally {
      quiet.mockRestore()
    }
    q = async (text, params = []) => await sql.query(text, params)
    closeAll = () => sql.end()
    periodId = String(
      (await one(`SELECT id FROM reporting_periods WHERE org_id = $1 ORDER BY year DESC LIMIT 1`, [CN_ORG])).id,
    )
    requesterId = String((await one(`SELECT id FROM users WHERE org_id = $1 ORDER BY email LIMIT 1`, [CN_ORG])).id)
    globalThis.fetch = fakeStorage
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

  it('stores the statement in the database without Supabase Storage, once', async () => {
    const { id, token } = await newRequest()
    const bytes = pdf()
    const r = await submit({
      upload_token: token,
      ...fields,
      isae_reference: 'ISAE 3410',
      statement_pdf_b64: bytes.toString('base64'),
    })
    expect(r.statusCode).toBe(200)
    expect(r.body).toEqual({ ok: true })
    const row = await one(
      `SELECT status, upload_token, signed_by, opinion_type, isae_reference, statement_pdf, statement_storage_path, statement_sha256
                             FROM assurance_requests WHERE id = $1`,
      [id],
    )
    expect(row).toMatchObject({
      status: 'signed',
      upload_token: null,
      signed_by: '张会计',
      opinion_type: 'limited',
      isae_reference: 'ISAE 3410',
      statement_storage_path: null,
    })
    expect(Buffer.compare(row.statement_pdf as Buffer, bytes)).toBe(0)
    expect(row.statement_sha256).toBe(createHash('sha256').update(bytes).digest('hex'))
    const chain = await one(
      `SELECT count(*)::int AS n FROM blockchain_records WHERE org_id = $1 AND record_type = 'assurance_signed' AND reference_id = $2`,
      [CN_ORG, id],
    )
    expect(chain.n).toBe(1)

    // The link is one-shot.
    const again = await submit({ upload_token: token, ...fields, statement_pdf_b64: bytes.toString('base64') })
    expect(again.statusCode).toBe(404)
    expect(again.body.code).toBe('assurance_token_invalid')
  })

  it('uploads to report-artifacts/org/<org>/assurance/<id>.pdf with Supabase Storage', async () => {
    useSupabase(true)
    try {
      const { id, token } = await newRequest()
      const bytes = pdf('supabase')
      const r = await submit({ upload_token: token, ...fields, statement_pdf_b64: bytes.toString('base64') })
      expect(r.statusCode).toBe(200)
      const key = `report-artifacts/org/${CN_ORG}/assurance/${id}.pdf`
      expect(Buffer.compare(objects.get(key)!, bytes)).toBe(0)
      const row = await one(`SELECT statement_pdf, statement_storage_path FROM assurance_requests WHERE id = $1`, [id])
      expect(row).toMatchObject({ statement_pdf: null, statement_storage_path: `org/${CN_ORG}/assurance/${id}.pdf` })
    } finally {
      useSupabase(false)
    }
  })

  it('refuses a file that is not a PDF, and keeps the link usable', async () => {
    const { id, token } = await newRequest()
    const r = await submit({
      upload_token: token,
      ...fields,
      statement_pdf_b64: Buffer.from('<html>not a pdf</html>').toString('base64'),
    })
    expect(r.statusCode).toBe(415)
    expect(r.body.code).toBe('invalid_pdf')
    expect(typeof r.body.error).toBe('string')
    expect(await one(`SELECT status, upload_token FROM assurance_requests WHERE id = $1`, [id])).toMatchObject({
      status: 'pending',
      upload_token: token,
    })
  })

  it('caps the decoded statement at 10 MB', async () => {
    const { id, token } = await newRequest()
    // Within the base64 length bound, but a few bytes over 10 MB once decoded.
    const over = Buffer.alloc(MAX + 3, 0x41)
    over.write('%PDF-', 0, 'latin1')
    const r = await submit({ upload_token: token, ...fields, statement_pdf_b64: over.toString('base64') })
    expect(r.statusCode).toBe(413)
    expect(r.body.code).toBe('statement_too_large')
    // Far beyond the bound: refused by the schema before decoding.
    const huge = await submit({
      upload_token: token,
      ...fields,
      statement_pdf_b64: 'A'.repeat(Math.ceil(MAX / 3) * 4 + 8),
    })
    expect(huge.statusCode).toBe(400)
    expect(huge.body.code).toBe('invalid_body')
    expect((await one(`SELECT status FROM assurance_requests WHERE id = $1`, [id])).status).toBe('pending')
  })

  it('validates the fields without echoing input', async () => {
    const { token } = await newRequest()
    const r = await submit({ upload_token: token, signed_by: '', opinion_type: 'opinion' })
    expect(r.statusCode).toBe(400)
    expect(r.body.code).toBe('invalid_body')
    const unknown = await submit({ upload_token: 'x'.repeat(36), ...fields })
    expect(unknown.statusCode).toBe(404)
    expect(unknown.body.code).toBe('assurance_token_invalid')
  })

  it('limits attempts per upload link (5 an hour), whatever the client address', async () => {
    const { token } = await newRequest()
    const bad = { upload_token: token, ...fields, statement_pdf_b64: Buffer.from('nope').toString('base64') }
    for (let i = 0; i < 5; i++) expect((await submit(bad)).statusCode).toBe(415)
    const sixth = await submit(bad)
    expect(sixth.statusCode).toBe(429)
    expect(sixth.body.code).toBe('rate_limited')
    // The raw token is never a rate-limit key.
    expect(
      await one(`SELECT count(*)::int AS n FROM rate_limit_buckets WHERE key LIKE '%' || $1 || '%'`, [token]),
    ).toMatchObject({ n: 0 })
    expect(
      await one(`SELECT count(*)::int AS n FROM rate_limit_buckets WHERE key = $1`, [
        `assurance:submit:token:${createHash('sha256').update(token).digest('hex')}`,
      ]),
    ).toMatchObject({ n: 1 })
  })

  it('limits attempts per client address (10 per 10 minutes)', async () => {
    const ip = '192.0.2.77'
    for (let i = 0; i < 10; i++)
      expect((await submit({ upload_token: randomUUID(), ...fields }, ip)).statusCode).toBe(404)
    const eleventh = await submit({ upload_token: randomUUID(), ...fields }, ip)
    expect(eleventh.statusCode).toBe(429)
    expect(eleventh.body.code).toBe('rate_limited')
  })

  it('uploads directly to a signed URL and signs with statement_upload_id', async () => {
    useSupabase(true)
    try {
      const { id, token } = await newRequest()
      const bytes = pdf('direct')
      const target = await post({
        action: 'assurance-statement-upload-url',
        upload_token: token,
        file_size: bytes.length,
      })
      expect(target.statusCode).toBe(200)
      const { assuranceUploadTargetSchema } = await import('../../../shared/contracts/org')
      const t = assuranceUploadTargetSchema.parse(target.body)
      if (t.mode !== 'direct') throw new Error('expected a direct upload')
      expect(t).toMatchObject({ content_type: 'application/pdf', max_bytes: MAX })
      const path = `org/${CN_ORG}/assurance/${id}-${t.upload_id}.pdf`
      // The intent is recorded until submit, so an abandoned upload is swept.
      expect(
        await one(`SELECT bucket, org_id FROM storage_upload_intents WHERE object_path = $1`, [path]),
      ).toMatchObject({ bucket: 'report-artifacts', org_id: CN_ORG })
      expect(browserPut(t.upload_url, bytes)).toBe(`report-artifacts/${path}`)

      const r = await submit({ upload_token: token, ...fields, statement_upload_id: t.upload_id })
      expect(r.statusCode).toBe(200)
      const row = await one(
        `SELECT status, statement_pdf, statement_storage_path, statement_sha256 FROM assurance_requests WHERE id = $1`,
        [id],
      )
      expect(row).toMatchObject({
        status: 'signed',
        statement_pdf: null,
        statement_storage_path: path,
        statement_sha256: createHash('sha256').update(bytes).digest('hex'),
      })
      expect(
        await one(`SELECT count(*)::int AS n FROM storage_upload_intents WHERE object_path = $1`, [path]),
      ).toMatchObject({ n: 0 })
      // The chain names the firm on the request, not a placeholder.
      expect(
        await one(
          `SELECT facility_name FROM blockchain_records WHERE record_type = 'assurance_signed' AND reference_id = $1`,
          [id],
        ),
      ).toMatchObject({ facility_name: '某会计师事务所' })
    } finally {
      useSupabase(false)
    }
  })

  it('refuses a direct upload that is not a PDF, deletes it, and keeps the link usable', async () => {
    useSupabase(true)
    try {
      const { id, token } = await newRequest()
      const t = (await post({ action: 'assurance-statement-upload-url', upload_token: token, file_size: 20 })).body as {
        upload_url: string
        upload_id: string
      }
      const key = browserPut(t.upload_url, Buffer.from('<html>not a pdf</html>'))
      const r = await submit({ upload_token: token, ...fields, statement_upload_id: t.upload_id })
      expect(r.statusCode).toBe(415)
      expect(r.body.code).toBe('invalid_pdf')
      expect(objects.has(key)).toBe(false)
      expect(await one(`SELECT status, upload_token FROM assurance_requests WHERE id = $1`, [id])).toMatchObject({
        status: 'pending',
        upload_token: token,
      })
      // Nothing uploaded under that id: 404 upload_missing.
      const missing = await submit({ upload_token: token, ...fields, statement_upload_id: randomUUID() })
      expect(missing.statusCode).toBe(404)
      expect(missing.body.code).toBe('upload_missing')
    } finally {
      useSupabase(false)
    }
  })

  it('checks size and link before issuing an upload URL, and says inline without storage', async () => {
    const { token } = await newRequest()
    const tooBig = await post({ action: 'assurance-statement-upload-url', upload_token: token, file_size: MAX + 1 })
    expect(tooBig.statusCode).toBe(413)
    expect(tooBig.body.code).toBe('statement_too_large')
    const empty = await post({ action: 'assurance-statement-upload-url', upload_token: token, file_size: 0 })
    expect(empty.statusCode).toBe(400)
    expect(empty.body.code).toBe('empty_file')
    const unknown = await post({ action: 'assurance-statement-upload-url', upload_token: randomUUID(), file_size: 100 })
    expect(unknown.statusCode).toBe(404)
    expect(unknown.body.code).toBe('assurance_token_invalid')
    // Without object storage the client falls back to statement_pdf_b64.
    expect(
      (await post({ action: 'assurance-statement-upload-url', upload_token: token, file_size: 100 })).body,
    ).toEqual({ mode: 'inline', max_bytes: MAX })
    // Both forms at once are refused by the schema.
    const both = await submit({
      upload_token: token,
      ...fields,
      statement_upload_id: randomUUID(),
      statement_pdf_b64: pdf().toString('base64'),
    })
    expect(both.statusCode).toBe(400)
    expect(both.body.code).toBe('invalid_body')
  })
})
