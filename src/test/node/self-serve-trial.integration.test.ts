/**
 * Self-serve sign-up, the 90-day trial and requests for the full platform —
 * real handlers against a throwaway Postgres.
 *
 *   NEXUS_TEST_PG_URL=postgresql://<you>@localhost:5432/<any db> npm test
 *
 * Creates nexus_it_<random> next to that database, applies db/migrations and
 * the reference seed, runs the flow, drops the database. Outgoing mail goes
 * through the real SMTP code path with nodemailer mocked, so the tests read
 * the verification codes from the captured emails.
 *
 * Covers: sign-up → verify → session → setup; wrong / expired codes, attempt
 * exhaustion and resend; per-IP and per-address rate limits; an address that
 * already has an account; the read-only gate (402 on writes, reads work,
 * allow-list, suspension wins); the full-platform request (+409); operator
 * listing, conversion (read-only lifts) and trial extension; the daily trial
 * job's idempotency and the cron guard.
 */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest'
import { pgDescribe } from './pgHarness'
import type { VercelRequest, VercelResponse } from '@vercel/node'

interface Mail {
  from?: string
  to: string[]
  subject: string
  html: string
  text?: string
  replyTo?: string
}
const outbox: Mail[] = []
vi.mock('nodemailer', () => ({
  default: {
    createTransport: () => ({
      sendMail: async (m: Mail) => {
        outbox.push(m)
        return { messageId: String(outbox.length) }
      },
    }),
  },
}))

const ADMIN_URL = process.env.NEXUS_TEST_PG_URL
const run = pgDescribe

const PLATFORM_ORG = '00000000-0000-0000-0000-0000000a0000'
const OPERATOR = { sub: '00000000-0000-0000-0000-0000000a0901', email: 'it.trial.ops@nexus.test' }
const DAY = 24 * 3600 * 1000

type Q = (text: string, params?: unknown[]) => Promise<Array<Record<string, unknown>>>
let q: Q
let dbName = ''
let closeAll: () => Promise<void> = async () => {}
const tokens: Record<string, string> = {}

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

const ROUTES: Record<string, () => Promise<{ default: (req: VercelRequest, res: VercelResponse) => unknown }>> = {
  'auth/signup': () => import('../../../api/auth/signup'),
  'auth/login': () => import('../../../api/auth/login'),
  'auth/me': () => import('../../../api/auth/me'),
  'setup-checklist': () => import('../../../api/setup-checklist'),
  invitations: () => import('../../../api/invitations'),
  org: () => import('../../../api/org'),
  notifications: () => import('../../../api/notifications'),
  billing: () => import('../../../api/billing'),
  'platform/tenants': () => import('../../../api/platform/tenants'),
  'platform/upgrade-requests': () => import('../../../api/platform/upgrade-requests'),
  'cron/trial': () => import('../../../api/cron/trial'),
}

let ipSeq = 1
async function call(
  route: string,
  init: {
    method?: string
    as?: string
    bearer?: string
    query?: Record<string, string>
    body?: unknown
    ip?: string
    headers?: Record<string, string>
  } = {},
): Promise<Res> {
  const mod = await ROUTES[route]()
  const headers: Record<string, string> = { ...(init.headers ?? {}) }
  const bearer = init.bearer ?? (init.as ? tokens[init.as] : undefined)
  if (bearer) headers.authorization = `Bearer ${bearer}`
  const qs = new URLSearchParams(init.query ?? {}).toString()
  // A fresh client address per call keeps the public endpoints' IP rate limits out of the way.
  const ip = init.ip ?? `10.1.${(ipSeq >> 8) & 255}.${ipSeq++ & 255}`
  const req = {
    method: init.method ?? 'GET',
    url: `/api/${route}${qs ? `?${qs}` : ''}`,
    query: init.query ?? {},
    body: init.body,
    headers,
    socket: { remoteAddress: ip },
  }
  const res = mkRes()
  await mod.default(req as unknown as VercelRequest, res)
  return res
}
const one = async (text: string, params: unknown[] = []) => (await q(text, params))[0]
const mailTo = (email: string) => outbox.filter((m) => m.to.includes(email))
const lastMailTo = (email: string) => mailTo(email).at(-1)
const codeIn = (m: Mail | undefined) => /\b(\d{6})\b/.exec(m?.subject ?? '')?.[1] ?? ''

const signupBody = (over: Record<string, unknown> = {}) => ({
  name: 'Ada Lovelace',
  email: 'ada@example-foods.test',
  company: 'Example Foods',
  password: 'correct-horse-1',
  market: 'global',
  locale: 'en',
  consent: true,
  ...over,
})

async function signUp(
  over: Record<string, unknown> = {},
): Promise<{ verificationId: string; code: string; email: string }> {
  const body = signupBody(over)
  const r = await call('auth/signup', { method: 'POST', body })
  expect(r.statusCode, JSON.stringify(r.body)).toBe(202)
  return {
    verificationId: r.body.verificationId,
    code: codeIn(lastMailTo(String(body.email))),
    email: String(body.email),
  }
}

run('self-serve trial (real Postgres)', () => {
  let orgId = ''
  let cnOrgId = ''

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
    process.env.JWT_SECRET = 'trial-test-secret-'.padEnd(64, 'x')
    process.env.MFA_ENC_KEY = 'trial-test-mfa-key-'.padEnd(64, 'y')
    process.env.SMTP_HOST = 'smtp.office365.com'
    process.env.SMTP_PORT = '587'
    process.env.SMTP_SECURE = 'false'
    process.env.SMTP_USER = 'nexus@aeiforo.test'
    process.env.SMTP_PASS = 'app-password'
    process.env.EMAIL_FROM = 'Nexus <nexus@aeiforo.test>'
    process.env.SALES_NOTIFY_EMAIL = 'sales@aeiforo.test, founders@aeiforo.test'
    process.env.APP_BASE_URL = 'https://nexus.test'
    process.env.CRON_SECRET = 'cron-secret-for-tests'
    delete process.env.RESEND_API_KEY
    delete process.env.SIGNUP_REGION
    delete process.env.DATABASE_URL_EU
    delete process.env.NEXUS_TRUSTED_PROXY
    delete process.env.VERCEL

    const { migrate } = await import('../../../db/migrate')
    await migrate(process.env.DATABASE_URL)
    const { getDb } = await import('../../../server/platform/db')
    const sql = getDb()
    const { seedReference } = await import('../../../db/seeds/reference/index')
    const quiet = console.log
    console.log = () => {}
    try {
      await seedReference(sql)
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

    const bcrypt = await import('bcryptjs')
    await q(`INSERT INTO users (id, org_id, email, name, password_hash) VALUES ($1, $2, $3, 'IT Operator', $4)`, [
      OPERATOR.sub,
      PLATFORM_ORG,
      OPERATOR.email,
      bcrypt.hashSync('operator-pass-1', 4),
    ])
    await q(`INSERT INTO platform_operators (user_id, granted_by) VALUES ($1, 'test')`, [OPERATOR.sub])
    const { signToken } = await import('../../../server/auth/tokens')
    tokens.op = await signToken({ sub: OPERATOR.sub, org: PLATFORM_ORG, email: OPERATOR.email, org_region: 'us' })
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

  describe('sign-up → verify → session → setup', () => {
    it('validates input and requires consent', async () => {
      expect((await call('auth/signup', { method: 'POST', body: signupBody({ consent: false }) })).body).toMatchObject({
        code: 'consent_required',
      })
      const weak = await call('auth/signup', { method: 'POST', body: signupBody({ password: 'short' }) })
      expect(weak.statusCode).toBe(400)
      expect(weak.body).toMatchObject({ code: 'invalid_input', fields: { password: expect.any(String) } })
      expect((await call('auth/signup', { method: 'GET' })).statusCode).toBe(405)
    })

    it('emails a 6-digit code (only its HMAC is stored, with the bcrypt hash, never the password)', async () => {
      const s = await signUp()
      expect(s.code).toMatch(/^\d{6}$/)
      const mail = lastMailTo(s.email)!
      expect(mail.from).toBe('Nexus <nexus@aeiforo.test>')
      expect(mail.html).toContain('Example Foods')
      const row = await one(
        `SELECT code_hash, payload, expires_at - created_at AS ttl FROM signup_verifications WHERE id = $1`,
        [s.verificationId],
      )
      expect(String(row.code_hash)).not.toContain(s.code)
      const payload = row.payload as Record<string, unknown>
      expect(String(payload.passwordHash)).toMatch(/^\$2[aby]\$/)
      expect(JSON.stringify(payload)).not.toContain('correct-horse-1')
      expect(payload.consent).toMatchObject({ terms: true, privacy: true, personalInfo: false })
      tokens.pendingId = s.verificationId
      tokens.pendingCode = s.code
    })

    it('a wrong code is refused with the attempts left', async () => {
      const wrong = tokens.pendingCode === '111111' ? '222222' : '111111'
      const r = await call('auth/signup', {
        method: 'POST',
        query: { action: 'verify' },
        body: { verificationId: tokens.pendingId, code: wrong },
      })
      expect(r.statusCode).toBe(400)
      expect(r.body).toMatchObject({ code: 'code_invalid', attemptsLeft: 4 })
    })

    it('the right code creates the trial organisation and returns the login session, homed on /setup', async () => {
      const r = await call('auth/signup', {
        method: 'POST',
        query: { action: 'verify' },
        body: { verificationId: tokens.pendingId, code: tokens.pendingCode },
      })
      expect(r.statusCode, JSON.stringify(r.body)).toBe(201)
      expect(r.body.token).toEqual(expect.any(String))
      expect(r.body.user).toMatchObject({
        email: 'ada@example-foods.test',
        name: 'Ada Lovelace',
        primaryRole: 'platform_admin',
        homeRoute: '/setup',
        isPlatformOperator: false,
        subscription: { plan: 'trial', state: 'trial', daysLeft: 90, upgradeRequested: false },
      })
      expect(r.body.user.permissions).toEqual(expect.arrayContaining(['admin.org', 'admin.users']))
      orgId = r.body.user.orgId
      tokens.ada = r.body.token

      const org = await one(
        `SELECT o.plan, o.signup_source, o.seat_limit, o.kind, o.status, o.region, o.licensed_frameworks,
                                    o.trial_ends_at - o.trial_started_at AS len, s.market, s.ai_enabled
                             FROM organisations o JOIN org_settings s ON s.org_id = o.id WHERE o.id = $1`,
        [orgId],
      )
      expect(org).toMatchObject({
        plan: 'trial',
        signup_source: 'self_serve',
        seat_limit: 10,
        kind: 'tenant',
        status: 'active',
        region: 'us',
        licensed_frameworks: null,
        market: 'global',
        ai_enabled: true,
      })
      expect((org.len as { days: number }).days).toBe(90)
      expect(
        Number((await one(`SELECT count(*) AS n FROM roles WHERE org_id = $1 AND is_system`, [orgId])).n),
      ).toBeGreaterThan(5)
      expect(await one(`SELECT type FROM org_entities WHERE org_id = $1 AND parent_id IS NULL`, [orgId])).toMatchObject(
        { type: 'group' },
      )
      // The workspace carries the name the person typed, nothing of the demo's, and starts empty.
      expect(await one(`SELECT name, legal_name FROM organisations WHERE id = $1`, [orgId])).toEqual({
        name: 'Example Foods',
        legal_name: null,
      })
      expect(await one(`SELECT string_agg(name, '|') AS names FROM org_entities WHERE org_id = $1`, [orgId])).toEqual({
        names: 'Example Foods',
      })
      expect(
        await one(
          `SELECT (SELECT count(*) FROM facilities WHERE org_id = $1)::int AS facilities,
                  (SELECT count(*) FROM question_assignments WHERE org_id = $1)::int AS assignments,
                  (SELECT count(*) FROM reports WHERE org_id = $1)::int AS reports,
                  (SELECT count(*) FROM reporting_periods WHERE org_id = $1)::int AS periods,
                  (SELECT count(*) FROM users WHERE org_id = $1)::int AS users`,
          [orgId],
        ),
      ).toEqual({ facilities: 0, assignments: 0, reports: 0, periods: 0, users: 1 })
      expect(
        await one(`SELECT count(*)::int AS n FROM organisations o WHERE id = $1 AND to_jsonb(o)::text ~* 'aeiforo'`, [
          orgId,
        ]),
      ).toEqual({ n: 0 })
      expect(await one(`SELECT role FROM org_members WHERE org_id = $1`, [orgId])).toMatchObject({
        role: 'platform_admin',
      })
      expect(await one(`SELECT action FROM platform_audit_log WHERE target_org_id = $1`, [orgId])).toMatchObject({
        action: 'tenant.self_serve_signup',
      })
      const audit = await one(
        `SELECT details FROM audit_log WHERE org_id = $1 AND action = 'tenant.self_serve_signup'`,
        [orgId],
      )
      expect((audit.details as Record<string, unknown>).consent).toMatchObject({ terms: true })
      const v = await one(`SELECT consumed_at, payload FROM signup_verifications WHERE id = $1`, [tokens.pendingId])
      expect(v.consumed_at).not.toBeNull()
      expect((v.payload as Record<string, unknown>).passwordHash).toBeUndefined()
    })

    it('a used code cannot be replayed', async () => {
      const r = await call('auth/signup', {
        method: 'POST',
        query: { action: 'verify' },
        body: { verificationId: tokens.pendingId, code: tokens.pendingCode },
      })
      expect(r.statusCode).toBe(410)
      expect(r.body).toMatchObject({ code: 'verification_expired' })
    })

    it('the new admin signs in with the password and reaches the setup checklist', async () => {
      const login = await call('auth/login', {
        method: 'POST',
        body: { email: 'ada@example-foods.test', password: 'correct-horse-1' },
      })
      expect(login.statusCode).toBe(200)
      expect(login.body.user.subscription).toMatchObject({ plan: 'trial', state: 'trial' })
      const setup = await call('setup-checklist', { as: 'ada' })
      expect(setup.statusCode).toBe(200)
      const me = await call('auth/me', { as: 'ada' })
      expect(me.body.subscription).toMatchObject({ state: 'trial', daysLeft: 90 })
    })

    it('a mainland (cn) sign-up starts in Chinese with AI off, and records PIPL consent', async () => {
      const s = await signUp({
        name: '王静',
        email: 'wang.jing@lvshui.test',
        company: '绿水新能源',
        market: 'cn',
        locale: 'zh',
      })
      expect(lastMailTo(s.email)!.subject).toBe(`Nexus 验证码：${s.code}`)
      const r = await call('auth/signup', {
        method: 'POST',
        query: { action: 'verify' },
        body: { verificationId: s.verificationId, code: s.code },
      })
      expect(r.statusCode).toBe(201)
      cnOrgId = r.body.user.orgId
      tokens.wang = r.body.token
      expect(r.body.user.locale).toBe('zh')
      const org = await one(
        `SELECT o.name, o.name_zh, o.country, s.market, s.ai_enabled FROM organisations o JOIN org_settings s ON s.org_id = o.id WHERE o.id = $1`,
        [cnOrgId],
      )
      expect(org).toMatchObject({
        name: '绿水新能源',
        name_zh: '绿水新能源',
        country: 'CN',
        market: 'cn',
        ai_enabled: false,
      })
      const audit = await one(
        `SELECT details FROM audit_log WHERE org_id = $1 AND action = 'tenant.self_serve_signup'`,
        [cnOrgId],
      )
      expect((audit.details as Record<string, unknown>).consent).toMatchObject({ personalInfo: true })
    })
  })

  describe('codes: attempts, expiry, resend', () => {
    it('the 5th wrong code expires it; a resend after the cooldown issues a new one that works', async () => {
      const s = await signUp({ email: 'eve@sample-logistics.test', company: 'Sample Logistics' })
      const wrong = s.code === '000001' ? '000002' : '000001'
      for (let i = 1; i <= 4; i++) {
        const r = await call('auth/signup', {
          method: 'POST',
          query: { action: 'verify' },
          body: { verificationId: s.verificationId, code: wrong },
        })
        expect(r.body).toMatchObject({ code: 'code_invalid', attemptsLeft: 5 - i })
      }
      const fifth = await call('auth/signup', {
        method: 'POST',
        query: { action: 'verify' },
        body: { verificationId: s.verificationId, code: wrong },
      })
      expect(fifth.statusCode).toBe(429)
      expect(fifth.body).toMatchObject({ code: 'too_many_attempts' })
      const right = await call('auth/signup', {
        method: 'POST',
        query: { action: 'verify' },
        body: { verificationId: s.verificationId, code: s.code },
      })
      expect(right.statusCode).toBe(410)

      const tooSoon = await call('auth/signup', {
        method: 'POST',
        query: { action: 'resend' },
        body: { verificationId: s.verificationId },
      })
      expect(tooSoon.statusCode).toBe(429)
      expect(tooSoon.body).toMatchObject({ code: 'resend_too_soon', retryAfter: expect.any(Number) })

      await q(`UPDATE signup_verifications SET last_sent_at = now() - interval '2 minutes' WHERE id = $1`, [
        s.verificationId,
      ])
      const resent = await call('auth/signup', {
        method: 'POST',
        query: { action: 'resend' },
        body: { verificationId: s.verificationId },
      })
      expect(resent.statusCode).toBe(202)
      const code2 = codeIn(lastMailTo(s.email))
      const ok = await call('auth/signup', {
        method: 'POST',
        query: { action: 'verify' },
        body: { verificationId: s.verificationId, code: code2 },
      })
      expect(ok.statusCode).toBe(201)
    })

    it('an expired code is refused', async () => {
      const s = await signUp({ email: 'late@sample-logistics.test', company: 'Late Ltd' })
      await q(`UPDATE signup_verifications SET expires_at = now() - interval '1 second' WHERE id = $1`, [
        s.verificationId,
      ])
      const r = await call('auth/signup', {
        method: 'POST',
        query: { action: 'verify' },
        body: { verificationId: s.verificationId, code: s.code },
      })
      expect(r.statusCode).toBe(410)
      expect(r.body).toMatchObject({ code: 'verification_expired' })
      expect(
        await one(`SELECT count(*)::int AS n FROM users WHERE email = 'late@sample-logistics.test'`),
      ).toMatchObject({
        n: 0,
      })
    })

    it('sign-up is rate-limited per address and per IP', async () => {
      for (let i = 0; i < 5; i++)
        expect(
          (await call('auth/signup', { method: 'POST', body: signupBody({ email: 'spam@flood.test' }) })).statusCode,
        ).toBe(202)
      expect(
        (await call('auth/signup', { method: 'POST', body: signupBody({ email: 'spam@flood.test' }) })).statusCode,
      ).toBe(429)
      const ip = '10.9.9.9'
      for (let i = 0; i < 10; i++)
        expect(
          (await call('auth/signup', { method: 'POST', ip, body: signupBody({ email: `ip${i}@flood.test` }) }))
            .statusCode,
        ).toBe(202)
      expect(
        (await call('auth/signup', { method: 'POST', ip, body: signupBody({ email: 'ip10@flood.test' }) })).statusCode,
      ).toBe(429)
    })

    it('an address that already has an account gets the same answer, a "sign in instead" email, and can never verify', async () => {
      const before = Number((await one(`SELECT count(*) AS n FROM organisations`)).n)
      const r = await call('auth/signup', {
        method: 'POST',
        body: signupBody({ email: 'ADA@example-foods.test', company: 'Another Co' }),
      })
      expect(r.statusCode).toBe(202)
      expect(Object.keys(r.body).sort()).toEqual(['expiresIn', 'resendIn', 'verificationId'])
      const mail = lastMailTo('ada@example-foods.test')!
      expect(mail.subject).toBe('You already have a Nexus account')
      expect(mail.html).toContain('https://nexus.test/login')
      expect(codeIn(mail)).toBe('')
      for (const code of ['000000', '123456']) {
        const v = await call('auth/signup', {
          method: 'POST',
          query: { action: 'verify' },
          body: { verificationId: r.body.verificationId, code },
        })
        expect(v.body).toMatchObject({ code: 'code_invalid' })
      }
      expect(Number((await one(`SELECT count(*) AS n FROM organisations`)).n)).toBe(before)
    })
  })

  describe('expired trial is read-only', () => {
    beforeAll(async () => {
      await q(`UPDATE organisations SET trial_ends_at = now() - interval '1 minute' WHERE id = $1`, [orgId])
    })

    it('every write answers 402 trial_expired (localised); reads keep working', async () => {
      const inv = await call('invitations', { method: 'POST', as: 'ada', body: { invitations: [] } })
      expect(inv.statusCode).toBe(402)
      expect(inv.body).toMatchObject({ code: 'trial_expired', trialEndsAt: expect.any(String) })
      expect(inv.body.error).toMatch(/read-only/)
      const org = await call('org', { method: 'POST', as: 'ada', query: { action: 'anything' }, body: {} })
      expect(org.statusCode).toBe(402)
      // The user's own language wins over the browser header.
      const header = await call('org', { method: 'POST', as: 'ada', body: {}, headers: { 'accept-language': 'zh-CN' } })
      expect(header.statusCode).toBe(402)
      expect(header.body.error).toBe(
        'Your trial has ended, so this organisation is read-only. Request the full platform to make changes.',
      )

      expect((await call('setup-checklist', { as: 'ada' })).statusCode).toBe(200)
      expect((await call('notifications', { as: 'ada' })).statusCode).toBe(200)
      const me = await call('auth/me', { as: 'ada' })
      expect(me.statusCode).toBe(200)
      expect(me.body.subscription).toMatchObject({ state: 'trial_expired', daysLeft: 0 })
    })

    it('a Chinese user gets the message in Chinese', async () => {
      await q(`UPDATE organisations SET trial_ends_at = now() - interval '1 minute' WHERE id = $1`, [cnOrgId])
      const r = await call('org', { method: 'POST', as: 'wang', body: {} })
      expect(r.statusCode).toBe(402)
      expect(r.body.error).toContain('试用期已结束')
      await q(`UPDATE organisations SET trial_ends_at = now() + interval '20 days' WHERE id = $1`, [cnOrgId])
    })

    it('allow-listed writes still pass the gate (notifications)', async () => {
      const r = await call('notifications', { method: 'POST', as: 'ada', body: { action: 'mark-all-read' } })
      expect(r.statusCode).toBe(200)
    })

    it('suspension wins over the trial (401, not 402)', async () => {
      await q(`UPDATE organisations SET status = 'suspended' WHERE id = $1`, [orgId])
      expect((await call('org', { method: 'POST', as: 'ada', body: {} })).statusCode).toBe(401)
      await q(`UPDATE organisations SET status = 'active' WHERE id = $1`, [orgId])
    })
  })

  describe('requesting the full platform', () => {
    it('any member reads the state; no request yet', async () => {
      const r = await call('billing', { as: 'ada' })
      expect(r.statusCode).toBe(200)
      expect(r.body).toMatchObject({
        subscription: { plan: 'trial', state: 'trial_expired', signupSource: 'self_serve' },
        openRequest: null,
        canRequest: true,
      })
    })

    it('the admin requests it (allowed while read-only): saved, sales alerted, requester confirmed, admins notified', async () => {
      outbox.length = 0
      const r = await call('billing', {
        method: 'POST',
        as: 'ada',
        body: {
          seats: 25,
          message: '<b>Call me</b> after 3pm',
          contactPhone: '+44 20 7946 0000',
          planInterest: 'enterprise',
        },
      })
      expect(r.statusCode, JSON.stringify(r.body)).toBe(201)
      expect(r.body).toMatchObject({
        request: { status: 'open', seats: 25, contactPhone: '+44 20 7946 0000' },
        subscription: { upgradeRequested: true },
        salesNotified: true,
        confirmationSent: true,
      })
      const sales = outbox.find((m) => m.to.includes('sales@aeiforo.test'))!
      expect(sales.to).toEqual(['sales@aeiforo.test', 'founders@aeiforo.test'])
      expect(sales.replyTo).toBe('ada@example-foods.test')
      expect(sales.subject).toBe('Full platform requested · Example Foods')
      expect(sales.html).toContain('&lt;b&gt;Call me&lt;/b&gt;')
      expect(sales.html).toContain('https://nexus.test/console')
      const confirm = lastMailTo('ada@example-foods.test')!
      expect(confirm.subject).toBe('We have received your request for the full Nexus platform')
      expect(confirm.html).toContain('https://nexus.test/settings/workspace-access')
      expect(`${confirm.subject} ${confirm.text}`).not.toMatch(/enterprise|standard|price/i)
      expect(
        await one(`SELECT kind FROM notifications WHERE org_id = $1 AND kind = 'full_platform_requested'`, [orgId]),
      ).toBeTruthy()
      expect(
        await one(`SELECT action FROM audit_log WHERE org_id = $1 AND action = 'full_platform.requested'`, [orgId]),
      ).toBeTruthy()
    })

    it('a second request while one is open is a 409; the session shows it', async () => {
      const r = await call('billing', { method: 'POST', as: 'ada', body: {} })
      expect(r.statusCode).toBe(409)
      expect(r.body).toMatchObject({ code: 'request_open' })
      const me = await call('auth/me', { as: 'ada' })
      expect(me.body.subscription.upgradeRequested).toBe(true)
    })
  })

  describe('operator console', () => {
    let requestId = ''

    it('lists requests with organisation, trial dates and requester', async () => {
      const r = await call('platform/upgrade-requests', { as: 'op' })
      expect(r.statusCode).toBe(200)
      const row = (r.body as Array<{ orgId: string; id: string }>).find((x) => x.orgId === orgId)!
      expect(row).toMatchObject({
        orgName: 'Example Foods',
        status: 'open',
        seats: 25,
        signupSource: 'self_serve',
        subscriptionState: 'trial_expired',
        requestedBy: { email: 'ada@example-foods.test', name: 'Ada Lovelace' },
        trialStartedAt: expect.any(String),
        trialEndsAt: expect.any(String),
      })
      requestId = row.id
      expect((await call('platform/upgrade-requests', { as: 'ada' })).statusCode).toBe(403)
    })

    it('the tenants list carries the trial facts', async () => {
      const r = await call('platform/tenants', { as: 'op' })
      expect((r.body as Array<{ id: string }>).find((t) => t.id === orgId)).toMatchObject({
        signupSource: 'self_serve',
        subscriptionState: 'trial_expired',
        upgradeRequested: true,
        daysLeft: 0,
      })
    })

    it('moves a request along; converting needs a tier', async () => {
      const c = await call('platform/upgrade-requests', {
        method: 'PATCH',
        as: 'op',
        body: { id: requestId, status: 'contacted', notes: 'Call booked' },
      })
      expect(c.statusCode).toBe(200)
      expect(c.body).toMatchObject({ status: 'contacted', notes: 'Call booked', handledBy: { email: OPERATOR.email } })
      const bad = await call('platform/upgrade-requests', {
        method: 'PATCH',
        as: 'op',
        body: { id: requestId, status: 'converted' },
      })
      expect(bad.statusCode).toBe(400)
    })

    it('converting lifts read-only at once and tells the client the full platform is active', async () => {
      outbox.length = 0
      const r = await call('platform/upgrade-requests', {
        method: 'PATCH',
        as: 'op',
        body: { id: requestId, status: 'converted', convertTo: 'enterprise', seats: 50 },
      })
      expect(r.statusCode, JSON.stringify(r.body)).toBe(200)
      expect(r.body).toMatchObject({
        status: 'converted',
        plan: 'enterprise',
        seatLimit: 50,
        subscriptionState: 'active',
        trialEndsAt: null,
        clientEmailed: true,
      })
      const mail = lastMailTo('ada@example-foods.test')!
      expect(mail.subject).toBe('The full Nexus platform is now active for Example Foods')
      expect(`${mail.subject} ${mail.text}`).not.toMatch(/enterprise|standard|price/i)
      expect(
        await one(
          `SELECT action FROM platform_audit_log WHERE target_org_id = $1 AND action = 'tenant.convert_full_platform'`,
          [orgId],
        ),
      ).toBeTruthy()
      const write = await call('org', { method: 'POST', as: 'ada', body: {} })
      expect(write.statusCode).not.toBe(402)
      const me = await call('auth/me', { as: 'ada' })
      expect(me.body.subscription).toMatchObject({
        plan: 'enterprise',
        state: 'active',
        daysLeft: null,
        upgradeRequested: false,
      })
      const again = await call('platform/upgrade-requests', {
        method: 'PATCH',
        as: 'op',
        body: { id: requestId, status: 'declined' },
      })
      expect(again.statusCode).toBe(409)
      expect(again.body).toMatchObject({ code: 'request_closed' })
      expect((await call('billing', { method: 'POST', as: 'ada', body: {} })).body).toMatchObject({
        code: 'already_full',
      })
    })

    it('extends a trial (from today when it already ended), audited, and re-arms reminders', async () => {
      await q(`UPDATE organisations SET trial_ends_at = now() - interval '5 days' WHERE id = $1`, [cnOrgId])
      await q(`INSERT INTO trial_notices (org_id, kind) VALUES ($1, 'expired') ON CONFLICT DO NOTHING`, [cnOrgId])
      const r = await call('platform/tenants', {
        method: 'POST',
        as: 'op',
        query: { id: cnOrgId, action: 'extend-trial' },
        body: { days: 30, reason: 'Board meeting moved' },
      })
      expect(r.statusCode, JSON.stringify(r.body)).toBe(200)
      expect(r.body).toMatchObject({ subscriptionState: 'trial', daysLeft: 30 })
      expect(await one(`SELECT count(*)::int AS n FROM trial_notices WHERE org_id = $1`, [cnOrgId])).toMatchObject({
        n: 0,
      })
      expect(
        await one(`SELECT action FROM platform_audit_log WHERE target_org_id = $1 AND action = 'tenant.extend_trial'`, [
          cnOrgId,
        ]),
      ).toBeTruthy()
      const paid = await call('platform/tenants', {
        method: 'POST',
        as: 'op',
        query: { id: orgId, action: 'extend-trial' },
        body: { days: 30 },
      })
      expect(paid.statusCode).toBe(409)
    })
  })

  describe('daily trial job', () => {
    it('the cron endpoint fails closed without the secret', async () => {
      const saved = process.env.CRON_SECRET
      delete process.env.CRON_SECRET
      expect((await call('cron/trial')).statusCode).toBe(503)
      process.env.CRON_SECRET = saved
      expect((await call('cron/trial', { bearer: 'wrong' })).statusCode).toBe(401)
    })

    it("sends the due reminder once, in the admin's language, and is idempotent", async () => {
      await q(`UPDATE organisations SET trial_ends_at = now() + interval '6 days' WHERE id = $1`, [cnOrgId])
      outbox.length = 0
      const first = await call('cron/trial', { bearer: 'cron-secret-for-tests' })
      expect(first.statusCode).toBe(200)
      expect(first.body.notices).toMatchObject({ d7: 1 })
      const mail = lastMailTo('wang.jing@lvshui.test')!
      expect(mail.subject).toBe('您的 Nexus 试用期将在 6 天后结束')
      expect(mail.html).toContain('https://nexus.test/settings/workspace-access')
      expect(
        await one(`SELECT kind FROM notifications WHERE org_id = $1 AND kind = 'trial_reminder'`, [cnOrgId]),
      ).toBeTruthy()

      const second = await call('cron/trial', { bearer: 'cron-secret-for-tests' })
      expect(second.body.notices).toEqual({ d14: 0, d7: 0, d1: 0, expired: 0 })
      expect(mailTo('wang.jing@lvshui.test')).toHaveLength(1)
    })

    it('sends the expiry notice once the trial has ended', async () => {
      const { runTrialNotices } = await import('../../../server/tenancy/trialNotices')
      const { getDb } = await import('../../../server/platform/db')
      const stats = await runTrialNotices(getDb(), { now: new Date(Date.now() + 7 * DAY) })
      expect(stats.notices.expired).toBe(1)
      expect((await runTrialNotices(getDb(), { now: new Date(Date.now() + 8 * DAY) })).notices.expired).toBe(0)
    })

    it('purges sign-up attempts older than a week', async () => {
      await q(`UPDATE signup_verifications SET created_at = now() - interval '8 days' WHERE email = 'spam@flood.test'`)
      const r = await call('cron/trial', { bearer: 'cron-secret-for-tests' })
      expect(r.body.purgedSignups).toBeGreaterThanOrEqual(5)
    })
  })
})
