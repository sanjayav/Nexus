/**
 * Sessions and account recovery on a throwaway Postgres: sign-in, refresh,
 * sign-out-everywhere (token_version), forgot / reset password, and MFA
 * enrolment through to an MFA sign-in.
 *
 *   NEXUS_TEST_PG_URL=postgresql://<you>@localhost:5432/postgres npm run test:pg
 */
import crypto from 'node:crypto'
import { it, expect, beforeAll, afterAll, describe } from 'vitest'
import * as OTPAuth from 'otpauth'
import { pgDescribe, createTestDb, invoke, type CallInit, type Query, type TestDb } from './pgHarness'

const ADMIN = { id: '00000000-0000-0000-0000-000000000100', email: 'admin@aeiforo.com', password: 'demo2026' }
const MAYA = { id: '00000000-0000-0000-0000-000000000201', email: 'maya@aeiforo.com', password: 'demo2026' }
const TL = { id: '00000000-0000-0000-0000-000000000101', email: 'tl@aeiforo.com', password: 'demo2026' }

type Route =
  | 'login'
  | 'me'
  | 'refresh'
  | 'sessions'
  | 'forgot'
  | 'reset'
  | 'enroll'
  | 'verify-enroll'
  | 'mfa-verify'
  | 'mfa-status'
const modules: Record<Route, () => Promise<{ default: Parameters<typeof invoke>[0] }>> = {
  login: () => import('../../../api/auth/login'),
  me: () => import('../../../api/auth/me'),
  refresh: () => import('../../../api/auth/refresh'),
  sessions: () => import('../../../api/auth/sessions'),
  forgot: () => import('../../../api/auth/forgot-password'),
  reset: () => import('../../../api/auth/reset-password'),
  enroll: () => import('../../../api/auth/mfa/enroll'),
  'verify-enroll': () => import('../../../api/auth/mfa/verify-enroll'),
  'mfa-verify': () => import('../../../api/auth/mfa/verify'),
  'mfa-status': () => import('../../../api/auth/mfa/status'),
}
const call = async (r: Route, init: CallInit = {}) => invoke((await modules[r]()).default, { method: 'POST', ...init })
let db: TestDb
let q: Query
let ipSeq = 0
/** A fresh client IP per call keeps the per-IP limits out of the way. */
const ip = () => `10.9.${Math.floor(++ipSeq / 250)}.${ipSeq % 250}`

async function login(u: { email: string; password: string }) {
  const r = await call('login', { body: { email: u.email, password: u.password }, ip: ip() })
  expect(r.statusCode, JSON.stringify(r.body)).toBe(200)
  return r.body as { token: string; expiresAt: string; user: { id: string } }
}

/** Store a reset link for a user the way forgot-password does and return the raw token. */
async function resetLink(userId: string, expiresInMinutes = 30): Promise<string> {
  const raw = crypto.randomBytes(32).toString('base64url')
  const hash = crypto.createHash('sha256').update(raw).digest('hex')
  await q(
    `INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES ($1, $2, now() + make_interval(mins => $3::int))`,
    [userId, hash, expiresInMinutes],
  )
  return raw
}

pgDescribe('sessions, password reset and MFA (real Postgres)', () => {
  beforeAll(async () => {
    db = await createTestDb('auth')
    q = db.q
  }, 240_000)
  afterAll(async () => {
    await db.close()
  })

  describe('sessions', () => {
    it('sign-in returns a 12-hour token with expiresAt', async () => {
      const s = await login(ADMIN)
      const hours = (new Date(s.expiresAt).getTime() - Date.now()) / 3_600_000
      expect(hours).toBeGreaterThan(11.9)
      expect(hours).toBeLessThanOrEqual(12)
      expect((await call('me', { method: 'GET', bearer: s.token })).statusCode).toBe(200)
    })

    it('refresh issues a new working token; API keys and missing tokens cannot refresh', async () => {
      const s = await login(ADMIN)
      const r = await call('refresh', { bearer: s.token, ip: ip() })
      expect(r.statusCode).toBe(200)
      expect(r.body).toMatchObject({ token: expect.any(String), expiresAt: expect.any(String) })
      expect((await call('me', { method: 'GET', bearer: r.body.token as string })).statusCode).toBe(200)
      expect((await call('refresh', { ip: ip() })).statusCode).toBe(401)
      expect((await call('refresh', { bearer: 'aei_not-a-real-key', ip: ip() })).statusCode).toBe(401)
    })

    it('refresh refuses a session whose sign-in is older than 30 days (reauth_required)', async () => {
      const { signSession } = await import('../../../server/auth/tokens')
      const old = Math.floor(Date.now() / 1000) - 31 * 24 * 3600
      const tv = Number((await q(`SELECT token_version FROM users WHERE id = $1`, [ADMIN.id]))[0].token_version)
      const fresh = await signSession({
        sub: ADMIN.id,
        org: '00000000-0000-0000-0000-000000000001',
        email: ADMIN.email,
        org_region: 'us',
        tv,
        authAt: old,
      })
      const r = await call('refresh', { bearer: fresh.token, ip: ip() })
      expect(r.statusCode).toBe(401)
      expect(r.body.code).toBe('reauth_required')
    })

    it('DELETE /api/auth/sessions signs out every device (token_version)', async () => {
      const a = await login(TL)
      const b = await login(TL)
      expect((await call('sessions', { method: 'DELETE', bearer: a.token })).statusCode).toBe(204)
      for (const t of [a.token, b.token]) {
        const r = await call('me', { method: 'GET', bearer: t })
        expect(r.statusCode).toBe(401)
        expect(r.body.code).toBe('session_revoked')
        expect((await call('refresh', { bearer: t, ip: ip() })).statusCode).toBe(401)
      }
      const audit = await q(`SELECT 1 FROM audit_log WHERE user_id = $1 AND action = 'auth.sessions_revoked'`, [TL.id])
      expect(audit.length).toBe(1)
      // A new sign-in works again.
      expect((await call('me', { method: 'GET', bearer: (await login(TL)).token })).statusCode).toBe(200)
    })
  })

  describe('forgot / reset password', () => {
    it('forgot-password answers the same for known and unknown addresses; only active users get a link', async () => {
      const before = Number((await q(`SELECT count(*)::int AS n FROM password_resets`))[0].n)
      const known = await call('forgot', { body: { email: MAYA.email }, ip: ip() })
      const unknown = await call('forgot', { body: { email: 'nobody@example.com' }, ip: ip() })
      expect(known.statusCode).toBe(200)
      expect(unknown.statusCode).toBe(200)
      expect(known.body).toEqual(unknown.body)
      const after = Number((await q(`SELECT count(*)::int AS n FROM password_resets`))[0].n)
      expect(after).toBe(before + 1)
    })

    it('forgot-password is rate limited per address', async () => {
      const codes: number[] = []
      for (let i = 0; i < 4; i++)
        codes.push((await call('forgot', { body: { email: 'limit@example.com' }, ip: ip() })).statusCode)
      expect(codes).toEqual([200, 200, 200, 429])
    })

    it('reset-password: invalid, weak, expired and reused links are refused', async () => {
      expect((await call('reset', { body: { token: 'nope', password: 'Correct-horse-1' }, ip: ip() })).body.code).toBe(
        'reset_invalid',
      )
      const weak = await call('reset', { body: { token: await resetLink(MAYA.id), password: 'short' }, ip: ip() })
      expect(weak.statusCode).toBe(400)
      expect(weak.body.code).toBe('invalid_body')
      const expired = await call('reset', {
        body: { token: await resetLink(MAYA.id, -1), password: 'Correct-horse-1' },
        ip: ip(),
      })
      expect(expired.body.code).toBe('reset_expired')
    })

    it('a reset sets the password, revokes every session and cannot be reused', async () => {
      const before = await login(MAYA)
      const token = await resetLink(MAYA.id)
      const r = await call('reset', { body: { token, password: 'Correct-horse-1' }, ip: ip() })
      expect(r.statusCode).toBe(200)
      expect((await call('me', { method: 'GET', bearer: before.token })).body.code).toBe('session_revoked')
      expect((await call('reset', { body: { token, password: 'Another-pass-2' }, ip: ip() })).body.code).toBe(
        'reset_used',
      )
      expect((await call('login', { body: { email: MAYA.email, password: 'demo2026' }, ip: ip() })).statusCode).toBe(
        401,
      )
      await login({ email: MAYA.email, password: 'Correct-horse-1' })
    })

    it('a reset never re-activates a deactivated account', async () => {
      const user = (
        await q(
          `SELECT id FROM users WHERE org_id = '00000000-0000-0000-0000-000000000001' AND id NOT IN ($1, $2, $3) AND password_hash <> '' LIMIT 1`,
          [ADMIN.id, MAYA.id, TL.id],
        )
      )[0]
      await q(`UPDATE users SET is_active = false WHERE id = $1`, [user.id])
      const r = await call('reset', {
        body: { token: await resetLink(user.id as string), password: 'Correct-horse-1' },
        ip: ip(),
      })
      expect(r.statusCode).toBe(200)
      expect((await q(`SELECT is_active FROM users WHERE id = $1`, [user.id]))[0].is_active).toBe(false)
    })
  })

  describe('MFA', () => {
    it('enrol → confirm → sign-in needs the code → verify issues the session', async () => {
      const s = await login(ADMIN)
      const enroll = await call('enroll', { bearer: s.token, ip: ip() })
      expect(enroll.statusCode).toBe(200)
      const { otpauthUri, recoveryCodes } = enroll.body as { otpauthUri: string; recoveryCodes: string[] }
      expect(recoveryCodes.length).toBeGreaterThan(0)
      const totp = OTPAuth.URI.parse(otpauthUri) as OTPAuth.TOTP

      expect((await call('verify-enroll', { bearer: s.token, body: { code: '000000' } })).body.code).toBe(
        'mfa_code_invalid',
      )
      expect((await call('verify-enroll', { bearer: s.token, body: { code: totp.generate() } })).statusCode).toBe(200)
      expect((await call('enroll', { bearer: s.token, ip: ip() })).body.code).toBe('mfa_already_enabled')
      expect((await call('mfa-status', { method: 'GET', bearer: s.token })).body).toMatchObject({ enabled: true })

      const first = await call('login', { body: { email: ADMIN.email, password: ADMIN.password }, ip: ip() })
      expect(first.body).toMatchObject({ mfaRequired: true, tempToken: expect.any(String) })
      const tempToken = first.body.tempToken as string
      // The challenge token is not a session.
      expect((await call('me', { method: 'GET', bearer: tempToken })).statusCode).toBe(401)
      const bad = await call('mfa-verify', { body: { tempToken, code: '000000' }, ip: ip() })
      expect(bad.body.code).toBe('mfa_code_invalid')
      const ok = await call('mfa-verify', { body: { tempToken, code: recoveryCodes[0] }, ip: ip() })
      expect(ok.statusCode).toBe(200)
      expect(ok.body).toMatchObject({
        token: expect.any(String),
        expiresAt: expect.any(String),
        usedRecoveryCode: true,
      })
      // A recovery code works once.
      expect((await call('mfa-verify', { body: { tempToken, code: recoveryCodes[0] }, ip: ip() })).body.code).toBe(
        'mfa_code_invalid',
      )
    })
  })
})
