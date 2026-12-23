/**
 * E4 — persona home API + phone / SMS-code sign-in, real handlers on a
 * throwaway Postgres (same harness as api-security.integration.test.ts).
 *
 *   NEXUS_TEST_PG_URL=postgresql://<you>@localhost:5432/postgres npm test
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { pgDescribe, demoAsOrdinaryTenant } from './pgHarness'
import type { VercelRequest, VercelResponse } from '@vercel/node'

const ADMIN_URL = process.env.NEXUS_TEST_PG_URL
const run = pgDescribe

const DEMO_ORG = '00000000-0000-0000-0000-000000000001'
const CN_ORG = '00000000-0000-0000-0000-0000000c0001'
const PLATFORM_ORG = '00000000-0000-0000-0000-0000000a0000'
const U = {
  admin: { sub: '00000000-0000-0000-0000-000000000100', email: 'admin@aeiforo.com', org: DEMO_ORG },
  tl: { sub: '00000000-0000-0000-0000-000000000101', email: 'tl@aeiforo.com', org: DEMO_ORG },
  maya: { sub: '00000000-0000-0000-0000-000000000201', email: 'maya@aeiforo.com', org: DEMO_ORG },
  aud: { sub: '00000000-0000-0000-0000-000000000202', email: 'aud@aeiforo.com', org: DEMO_ORG },
  board: { sub: '00000000-0000-0000-0000-000000000302', email: 'board@aeiforo.com', org: DEMO_ORG },
  liu: { sub: '00000000-0000-0000-0000-0000000c0105', email: 'liu.yang@aeiforo-cn.example', org: CN_ORG },
  zhao: { sub: '00000000-0000-0000-0000-0000000c0106', email: 'zhao.xue@aeiforo-cn.example', org: CN_ORG },
}

type Q = (text: string, params?: unknown[]) => Promise<Array<Record<string, unknown>>>
let q: Q
let dbName = ''
let closeAll: () => Promise<void> = async () => {}
const tokens: Record<string, string> = {}

interface Res {
  statusCode: number
  body: Record<string, unknown>
  headers: Record<string, string>
}
function mkRes(): Res & VercelResponse {
  const r = {
    statusCode: 200,
    body: {} as Record<string, unknown>,
    headers: {} as Record<string, string>,
    status(c: number) {
      r.statusCode = c
      return r
    },
    json(b: Record<string, unknown>) {
      r.body = b
      return r
    },
    send(b: Record<string, unknown>) {
      r.body = b
      return r
    },
    end() {
      return r
    },
    setHeader(k: string, v: string) {
      r.headers[k.toLowerCase()] = v
    },
  }
  return r as unknown as Res & VercelResponse
}

async function call(
  path: 'home' | 'otp',
  init: { method?: string; bearer?: string; body?: unknown; ip?: string; lang?: string } = {},
): Promise<Res> {
  const mod = path === 'home' ? await import('../../../api/dashboard/home') : await import('../../../api/auth/otp')
  const headers: Record<string, string> = {}
  if (init.bearer) headers.authorization = `Bearer ${init.bearer}`
  if (init.lang) headers['accept-language'] = init.lang
  const req = {
    method: init.method ?? (path === 'home' ? 'GET' : 'POST'),
    query: {},
    body: init.body,
    headers,
    socket: { remoteAddress: init.ip ?? '10.0.0.1' },
  }
  const res = mkRes()
  await mod.default(req as unknown as VercelRequest, res)
  return res
}
const send = (countryCode: string, phone: string, ip?: string) =>
  call('otp', { body: { action: 'send', countryCode, phone }, ip })
const verify = (countryCode: string, phone: string, code: string, ip?: string) =>
  call('otp', { body: { action: 'verify', countryCode, phone, code }, ip })
/** Let the next send for this number through the 60 s resend window. */
const ageCodes = (phone: string) =>
  q(`UPDATE auth_phone_codes SET created_at = created_at - interval '2 minutes' WHERE phone = $1`, [phone])

run('E4 persona home + phone sign-in (real Postgres)', () => {
  beforeAll(async () => {
    const pg = (await import('pg')).default
    dbName = `nexus_it_e4_${Math.random().toString(36).slice(2, 10)}`
    const admin = new pg.Client({ connectionString: ADMIN_URL })
    await admin.connect()
    await admin.query(`CREATE DATABASE ${dbName}`)
    await admin.end()
    const u = new URL(ADMIN_URL!)
    u.pathname = `/${dbName}`
    process.env.DATABASE_URL = u.toString()
    process.env.JWT_SECRET = 'integration-test-secret-'.padEnd(64, 'x')
    process.env.MFA_ENC_KEY = 'integration-test-mfa-key-'.padEnd(64, 'y')
    delete process.env.NEXUS_TRUSTED_PROXY
    delete process.env.VERCEL
    delete process.env.SMS_PROVIDER
    delete process.env.DATABASE_URL_CN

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
  }, 240_000)

  afterAll(async () => {
    await closeAll()
    if (!dbName) return
    const pg = (await import('pg')).default
    const admin = new pg.Client({ connectionString: ADMIN_URL })
    await admin.connect()
    await admin.query(`DROP DATABASE IF EXISTS ${dbName} WITH (FORCE)`)
    await admin.end()
  })

  // ── Persona home ──────────────────────────────────────────────────────
  describe('GET /api/dashboard/home', () => {
    it('401 without a session', async () => {
      expect((await call('home')).statusCode).toBe(401)
    })

    it('contributor: only their own assignments, no admin / queue / progress blocks', async () => {
      const r = await call('home', { bearer: tokens.maya })
      expect(r.statusCode).toBe(200)
      expect(r.body.persona).toBe('contributor')
      const mine = r.body.mine as { items: Array<{ id: string }>; counts: { total: number } }
      expect(mine.counts.total).toBeGreaterThan(0)
      const ids = mine.items.map((i) => i.id)
      const owners = await q(
        `SELECT DISTINCT lower(assignee_email) AS e FROM question_assignments WHERE id = ANY($1::uuid[])`,
        [ids],
      )
      expect(owners.map((o) => o.e)).toEqual(['maya@aeiforo.com'])
      for (const k of ['access', 'setup', 'review', 'approval', 'progress', 'signatures', 'auditor', 'operator'])
        expect(r.body[k], k).toBeUndefined()
    })

    it('contributor: returned items come first and carry the note', async () => {
      const row = (
        await q(
          `SELECT id, status, comment FROM question_assignments WHERE lower(assignee_email) = 'maya@aeiforo.com' AND status <> 'rejected' ORDER BY id LIMIT 1`,
        )
      )[0]
      await q(`UPDATE question_assignments SET status = 'rejected', comment = 'Missing March invoice' WHERE id = $1`, [
        row.id,
      ])
      try {
        const r = await call('home', { bearer: tokens.maya })
        const items = (r.body.mine as { items: Array<{ id: string; status: string; returnNote: string | null }> }).items
        const idx = items.findIndex((i) => i.id === row.id)
        expect(idx).toBeGreaterThanOrEqual(0)
        // Returned items lead the list (the seed may already hold others), and carry their note.
        expect(items.slice(0, idx + 1).every((i) => i.status === 'rejected')).toBe(true)
        expect(items[idx].returnNote).toBe('Missing March invoice')
      } finally {
        // Leave the seed as found: later tests (and re-runs) read the same rows.
        await q(`UPDATE question_assignments SET status = $2, comment = $3 WHERE id = $1`, [
          row.id,
          row.status,
          row.comment,
        ])
      }
    })

    it('reviewer queue excludes what the reviewer prepared (four-eyes) and stays in scope', async () => {
      // An item the reviewer would otherwise see (in their scope), now prepared by the reviewer.
      const before = await call('home', { bearer: tokens.tl })
      const queued = (before.body.review as { items: Array<{ id: string }> }).items
      expect(queued.length).toBeGreaterThan(0)
      const own = (await q(`SELECT id, prepared_by FROM question_assignments WHERE id = $1`, [queued[0].id]))[0]
      await q(`UPDATE question_assignments SET prepared_by = $1 WHERE id = $2`, [U.tl.sub, own.id])
      try {
        const r = await call('home', { bearer: tokens.tl })
        expect(r.body.persona).toBe('reviewer')
        const review = r.body.review as { items: Array<{ id: string }>; excludedOwn: number }
        expect(review.items.map((i) => i.id)).not.toContain(own.id)
        expect(review.excludedOwn).toBeGreaterThanOrEqual(1)
        expect(r.body.access).toBeUndefined()
        expect((r.body.progress as { orgWide: boolean }).orgWide).toBe(false)
      } finally {
        await q(`UPDATE question_assignments SET prepared_by = $2 WHERE id = $1`, [own.id, own.prepared_by])
      }
    })

    it('admin gets access health and the setup checklist; deadlines include the internal one', async () => {
      const r = await call('home', { bearer: tokens.admin })
      expect(r.body.persona).toBe('admin')
      expect(r.body.access).toMatchObject({ users: expect.any(Object), admins: expect.any(Number) })
      expect(r.body.setup).toMatchObject({ total: expect.any(Number), steps: expect.any(Array) })
      const deadlines = r.body.deadlines as Array<{ kind: string; date: string }>
      expect(deadlines.find((d) => d.kind === 'internal')?.date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    })

    it('CN org in zh: exchange deadline from the regulatory calendar, zh labels', async () => {
      const r = await call('home', { bearer: tokens.liu, lang: 'zh-CN' })
      expect(r.body.locale).toBe('zh')
      const ex = (r.body.deadlines as Array<{ kind: string; title: string | null; date: string }>).find(
        (d) => d.kind === 'exchange',
      )
      expect(ex?.date).toBe('2027-04-30')
      expect(ex?.title).toMatch(/交易所/)
    })

    it('auditor: read-only auditor block, no personal or queue blocks', async () => {
      const r = await call('home', { bearer: tokens.aud })
      expect(r.body.persona).toBe('auditor')
      expect(r.body.auditor).toMatchObject({ approved: expect.any(Number), published: expect.any(Array) })
      expect(r.body.mine).toBeUndefined()
      expect(r.body.review).toBeUndefined()
    })

    it('board signatory: signatures + summary, nothing else', async () => {
      const r = await call('home', { bearer: tokens.board })
      expect(r.body.persona).toBe('board')
      expect(Array.isArray(r.body.signatures)).toBe(true)
      expect(r.body.summary).toBeDefined()
      expect(r.body.mine).toBeUndefined()
      expect(r.body.progress).toBeUndefined()
    })

    it('platform operator: tenant counts only, never tenant data', async () => {
      const op = (await q(`SELECT u.id, u.email FROM users u JOIN platform_operators p ON p.user_id = u.id LIMIT 1`))[0]
      if (!op) return
      const { signToken } = await import('../../../server/auth/tokens')
      const tok = await signToken({ sub: String(op.id), org: PLATFORM_ORG, email: String(op.email), org_region: 'us' })
      const r = await call('home', { bearer: tok })
      expect(r.statusCode).toBe(200)
      expect(r.body.persona).toBe('operator')
      expect((r.body.operator as { tenants: { total: number } }).tenants.total).toBeGreaterThanOrEqual(2)
      for (const k of ['mine', 'summary', 'progress', 'access']) expect(r.body[k]).toBeUndefined()
    })

    it('a cn-region org fails closed when DATABASE_URL_CN is unset', async () => {
      await q(`UPDATE organisations SET region = 'cn' WHERE id = $1`, [CN_ORG])
      try {
        const { signToken } = await import('../../../server/auth/tokens')
        const tok = await signToken({ sub: U.zhao.sub, org: CN_ORG, email: U.zhao.email, org_region: 'cn' })
        const r = await call('home', { bearer: tok })
        expect(r.statusCode).toBe(503)
        expect(r.body.code).toBe('region_unavailable')
      } finally {
        await q(`UPDATE organisations SET region = 'us' WHERE id = $1`, [CN_ORG])
      }
    })
  })

  // ── Phone + SMS code ──────────────────────────────────────────────────
  describe('POST /api/auth/otp', () => {
    it('validates +86 / +852 / +853 mobile numbers', async () => {
      expect((await send('+86', '12345678901')).body.code).toBe('phone_invalid')
      expect((await send('+852', '3123 4567')).body.code).toBe('phone_invalid')
      expect((await send('+853', '5123 4567')).body.code).toBe('phone_invalid')
      expect((await send('+44', '7700900123')).statusCode).toBe(400)
    })

    it('sends a demo code outside production, stores only an HMAC, enforces the 60 s resend window', async () => {
      const r = await send('+86', '138 0000 0105', '10.0.1.1')
      expect(r.statusCode).toBe(200)
      expect(r.body).toMatchObject({
        sent: true,
        resendIn: 60,
        expiresIn: 300,
        demo: true,
        maskedPhone: '+86 138 **** 0105',
      })
      const row = (
        await q(
          `SELECT code_hash, user_id, provider FROM auth_phone_codes WHERE phone = '+8613800000105' ORDER BY created_at DESC LIMIT 1`,
        )
      )[0]
      expect(row.provider).toBe('demo')
      expect(row.user_id).toBe(U.liu.sub)
      expect(String(row.code_hash)).not.toContain('000000')
      const again = await send('+86', '13800000105', '10.0.1.1')
      expect(again.statusCode).toBe(429)
      expect(again.body.code).toBe('resend_too_soon')
    })

    it('signs in with the demo code once, then the code is consumed', async () => {
      const ok = await verify('+86', '13800000105', '000000', '10.0.1.1')
      expect(ok.statusCode).toBe(200)
      expect(typeof ok.body.token).toBe('string')
      expect((ok.body.user as { email: string; orgId: string }).email).toBe(U.liu.email)
      const { verifySessionJwt } = await import('../../../server/auth/tokens')
      expect((await verifySessionJwt(String(ok.body.token)))?.org).toBe(CN_ORG)
      const reuse = await verify('+86', '13800000105', '000000', '10.0.1.1')
      expect(reuse.statusCode).toBe(401)
      expect(reuse.body.code).toBe('code_invalid')
    })

    it('answers the same for a number with no account, which can never verify', async () => {
      const r = await send('+86', '139 1234 5678', '10.0.2.1')
      expect(r.statusCode).toBe(200)
      expect(r.body).toMatchObject({ sent: true, demo: true })
      const v = await verify('+86', '13912345678', '000000', '10.0.2.1')
      expect(v.statusCode).toBe(401)
    })

    it('burns the code after 5 wrong tries', async () => {
      const phone = '13800000106'
      expect((await send('+86', phone, '10.0.3.1')).statusCode).toBe(200)
      const left: unknown[] = []
      for (let i = 0; i < 4; i++) left.push((await verify('+86', phone, '111111', '10.0.3.1')).body.attemptsLeft)
      expect(left).toEqual([4, 3, 2, 1])
      const fifth = await verify('+86', phone, '111111', '10.0.3.1')
      expect(fifth.statusCode).toBe(429)
      expect(fifth.body.code).toBe('too_many_attempts')
      expect((await verify('+86', phone, '000000', '10.0.3.1')).statusCode).toBe(401)
    })

    it('expires a code after 5 minutes', async () => {
      const phone = '13800000106'
      await ageCodes('+86' + phone)
      expect((await send('+86', phone, '10.0.4.1')).statusCode).toBe(200)
      await q(
        `UPDATE auth_phone_codes SET expires_at = now() - interval '1 second' WHERE phone = $1 AND consumed_at IS NULL`,
        ['+86' + phone],
      )
      expect((await verify('+86', phone, '000000', '10.0.4.1')).statusCode).toBe(401)
    })

    it('refuses a deactivated account', async () => {
      const phone = '13800000106'
      await ageCodes('+86' + phone)
      await q(`UPDATE users SET is_active = false WHERE id = $1`, [U.zhao.sub])
      try {
        expect((await send('+86', phone, '10.0.5.1')).statusCode).toBe(200)
        expect((await verify('+86', phone, '000000', '10.0.5.1')).statusCode).toBe(401)
      } finally {
        await q(`UPDATE users SET is_active = true WHERE id = $1`, [U.zhao.sub])
      }
    })

    it('works for a Hong Kong (+852) number', async () => {
      expect((await send('+852', '5123 0202', '10.0.6.1')).statusCode).toBe(200)
      const ok = await verify('+852', '51230202', '000000', '10.0.6.1')
      expect(ok.statusCode).toBe(200)
      expect((ok.body.user as { email: string }).email).toBe('qian.hui@aeiforo-cn.example')
    })

    it('rate-limits sends per IP', async () => {
      const statuses: number[] = []
      for (let i = 0; i < 11; i++)
        statuses.push((await send('+86', `1370000${String(1000 + i)}`, '10.0.7.1')).statusCode)
      expect(statuses.slice(0, 10).every((s) => s === 200)).toBe(true)
      expect(statuses[10]).toBe(429)
    })

    it('refuses in production until an SMS provider is configured', async () => {
      const prev = process.env.NODE_ENV
      process.env.NODE_ENV = 'production'
      try {
        const r = await send('+86', '13800000107', '10.0.8.1')
        expect(r.statusCode).toBe(503)
        expect(r.body.code).toBe('sms_not_configured')
        process.env.SMS_PROVIDER = 'unknown-provider'
        expect((await verify('+86', '13800000107', '000000', '10.0.8.1')).body.code).toBe('sms_not_configured')
      } finally {
        process.env.NODE_ENV = prev
        delete process.env.SMS_PROVIDER
      }
    })
  })
})
