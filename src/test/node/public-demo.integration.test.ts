/**
 * The read-only public demo on a throwaway Postgres (migration 0506,
 * api/auth/demo.ts, server/auth/principal.ts, server/http/readOnly.ts):
 *
 *   - GET /api/auth/demo lists the demo's personas; POST issues a 2-hour demo
 *     session, and refuses anyone outside the demo organisation, inactive
 *     users and Nexus staff; per-IP rate limit; PUBLIC_DEMO=off.
 *   - The route-registry walk: every non-GET endpoint of every api/ route
 *     refuses a demo principal, except DEMO_READ_ONLY_ALLOWLIST.
 *   - Sign-out-everywhere is refused (the shared persona's token_version is
 *     untouched); refresh works and stays a demo session.
 *   - Reads work and write nothing (a row trigger on every table watches).
 *   - A password sign-in, an API key and SCIM in the demo organisation are read-only too.
 *   - Expired trials keep their own 402 behaviour.
 *
 *   NEXUS_TEST_PG_URL=postgresql://<you>@localhost:5432/postgres npm run test:pg
 */
import crypto from 'node:crypto'
import { readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { it, expect, beforeAll, afterAll, describe, vi } from 'vitest'
import { decodeJwt } from 'jose'
import { pgDescribe, createTestDb, invoke, type CallInit, type Query, type TestDb } from './pgHarness'

const DEMO_ORG = '00000000-0000-0000-0000-000000000001'
// Live collaboration: record the room access each session is granted.
const lb = vi.hoisted(() => ({ grants: [] as Array<{ pattern: string; access: string }> }))
vi.mock('../../../server/collab/liveblocks', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  getLiveblocks: () => ({
    prepareSession: () => ({
      FULL_ACCESS: 'full',
      READ_ACCESS: 'read',
      allow(pattern: string, access: string) {
        lb.grants.push({ pattern, access })
      },
      authorize: async () => ({ status: 200, body: '{"token":"lb"}' }),
    }),
  }),
}))

const ADMIN = { id: '00000000-0000-0000-0000-000000000100', email: 'admin@aeiforo.com', password: 'demo2026' }
const MAYA = { id: '00000000-0000-0000-0000-000000000201', email: 'maya@aeiforo.com' }
const TL = { id: '00000000-0000-0000-0000-000000000101', email: 'tl@aeiforo.com' }

type Handler = Parameters<typeof invoke>[0]
type Meta = { endpoints: Array<{ method: string; auth: string; permissions: readonly string[] }> }

const ROOT = process.cwd()
const rel = (f: string) => relative(ROOT, f).split('\\').join('/')
function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) {
      if (name.startsWith('_')) continue
      walk(p, out)
    } else if (/\.ts$/.test(name)) out.push(p)
  }
  return out
}
/** api/reports/[id]/ixbrl.ts → /api/reports/<uuid>/ixbrl; api/workflow/index.ts → /api/workflow. */
function urlOf(file: string): string {
  return (
    '/' +
    rel(file)
      .replace(/\.ts$/, '')
      .replace(/\/index$/, '')
      .replace(/\[[^\]]+\]/g, '00000000-0000-4000-8000-000000000000')
  )
}

/** SCIM speaks its own protocol with its own tokens (checked separately below). */
const ROUTE_FILES = walk(join(ROOT, 'api')).filter((f) => !rel(f).startsWith('api/scim/'))

/**
 * Public endpoints that never act for a signed-in principal: they create a
 * session or an account, or complete a token-gated step. A demo bearer sent
 * to them is ignored. Adding one is a review decision.
 */
const SESSIONLESS_PUBLIC = new Set([
  'POST /api/auth/login',
  'POST /api/auth/register',
  'POST /api/auth/forgot-password',
  'POST /api/auth/reset-password',
  'POST /api/auth/signup',
  'POST /api/auth/otp',
  'POST /api/auth/mfa/verify',
  'POST /api/auth/sso/initiate',
  'POST /api/auth/sso/exchange',
  'POST /api/auth/demo',
])

let db: TestDb
let q: Query
let ipSeq = 0
const ip = () => `10.77.${Math.floor(++ipSeq / 250)}.${ipSeq % 250}`

const mod = async (path: string): Promise<Handler> => ((await import(join(ROOT, path))) as { default: Handler }).default
const demoRoute = () => mod('api/auth/demo.ts')
const call = async (path: string, init: CallInit = {}) => invoke(await mod(path), { ip: ip(), ...init })

async function demoSession(userId: string, lang?: string) {
  const r = await invoke(await demoRoute(), { method: 'POST', body: { userId }, ip: ip(), lang })
  expect(r.statusCode, JSON.stringify(r.body)).toBe(200)
  return r.body as { token: string; expiresAt: string; user: { id: string; publicDemo: boolean } }
}

async function passwordLogin(email: string, password = 'demo2026') {
  const r = await call('api/auth/login.ts', { method: 'POST', url: '/api/auth/login', body: { email, password } })
  expect(r.statusCode, JSON.stringify(r.body)).toBe(200)
  return r.body.token as string
}

const tokenVersion = async (userId: string) =>
  Number((await q(`SELECT token_version FROM users WHERE id = $1`, [userId]))[0].token_version)

pgDescribe('the read-only public demo (real Postgres)', () => {
  beforeAll(async () => {
    db = await createTestDb('demo', { publicDemo: true })
    q = db.q
  }, 240_000)
  afterAll(async () => {
    delete process.env.PUBLIC_DEMO
    await db.close()
  })

  describe('schema (0506) and seed', () => {
    it('the seeded Aeiforo Group is the one public demo, never on a dated trial', async () => {
      const rows = await q(`SELECT id, trial_ends_at FROM organisations WHERE is_public_demo`)
      expect(rows).toEqual([{ id: DEMO_ORG, trial_ends_at: null }])
      // At most one public demo…
      const other = (await q(`SELECT id FROM organisations WHERE kind = 'tenant' AND NOT is_public_demo LIMIT 1`))[0].id
      await expect(
        q(`UPDATE organisations SET is_public_demo = true, trial_ends_at = NULL WHERE id = $1`, [other]),
      ).rejects.toThrow(/uq_organisations_public_demo/)
      // …and trial expiry can never reach it.
      await expect(
        q(`UPDATE organisations SET plan = 'trial', trial_ends_at = now() - interval '1 day' WHERE id = $1`, [
          DEMO_ORG,
        ]),
      ).rejects.toThrow(/organisations_public_demo_check/)
    })

    it('the trial reminder job never selects the demo, even on a trial plan', async () => {
      await q(`UPDATE organisations SET plan = 'trial' WHERE id = $1`, [DEMO_ORG])
      try {
        const { runTrialNotices } = await import('../../../server/tenancy/trialNotices')
        const { getDb } = await import('../../../server/platform/db')
        await runTrialNotices(getDb(), { now: new Date(Date.now() + 400 * 24 * 3600 * 1000) })
        expect(await q(`SELECT 1 FROM trial_notices WHERE org_id = $1`, [DEMO_ORG])).toEqual([])
      } finally {
        await q(`UPDATE organisations SET plan = 'standard' WHERE id = $1`, [DEMO_ORG])
      }
    })
  })

  describe('GET /api/auth/demo', () => {
    it('lists the active demo users, most senior role first, with no e-mail and no Nexus staff', async () => {
      const r = await invoke(await demoRoute(), { ip: ip() })
      expect(r.statusCode).toBe(200)
      const body = r.body as { enabled: boolean; personas: Array<Record<string, unknown>> }
      expect(body.enabled).toBe(true)
      const ids = body.personas.map((p) => p.id)
      expect(ids[0]).toBe(ADMIN.id)
      expect(ids).toContain(MAYA.id)
      expect(body.personas.find((p) => p.id === MAYA.id)).toEqual({
        id: MAYA.id,
        name: 'Maya Prasert',
        role: 'data_contributor',
        roleLabel: 'Data Contributor',
      })
      expect(JSON.stringify(body)).not.toMatch(/@/)
      const demoUsers = await q(
        `SELECT id FROM users WHERE org_id = $1 AND is_active AND id NOT IN (SELECT user_id FROM platform_operators)`,
        [DEMO_ORG],
      )
      expect(new Set(ids)).toEqual(new Set(demoUsers.map((u) => u.id)))
    })

    it('labels roles in the caller’s language', async () => {
      const r = await invoke(await demoRoute(), { ip: ip(), lang: 'zh-CN' })
      const maya = (r.body.personas as Array<{ id: string; roleLabel: string }>).find((p) => p.id === MAYA.id)
      expect(maya?.roleLabel).toBe('填报人')
    })

    it('leaves out inactive users; PUBLIC_DEMO=off turns the entry off', async () => {
      await q(`UPDATE users SET is_active = false WHERE id = $1`, [TL.id])
      try {
        const r = await invoke(await demoRoute(), { ip: ip() })
        expect((r.body.personas as Array<{ id: string }>).map((p) => p.id)).not.toContain(TL.id)
        const refused = await invoke(await demoRoute(), { method: 'POST', body: { userId: TL.id }, ip: ip() })
        expect(refused.statusCode).toBe(404)
        expect(refused.body.code).toBe('demo_persona_not_found')
      } finally {
        await q(`UPDATE users SET is_active = true WHERE id = $1`, [TL.id])
      }
      process.env.PUBLIC_DEMO = 'off'
      try {
        expect((await invoke(await demoRoute(), { ip: ip() })).body).toEqual({ enabled: false, personas: [] })
        const r = await invoke(await demoRoute(), { method: 'POST', body: { userId: MAYA.id }, ip: ip() })
        expect(r.statusCode).toBe(404)
        expect(r.body.code).toBe('demo_unavailable')
      } finally {
        delete process.env.PUBLIC_DEMO
      }
    })
  })

  describe('POST /api/auth/demo', () => {
    it('issues a 2-hour session marked demo, whose payload says publicDemo', async () => {
      const s = await demoSession(MAYA.id)
      const hours = (new Date(s.expiresAt).getTime() - Date.now()) / 3_600_000
      expect(hours).toBeGreaterThan(1.9)
      expect(hours).toBeLessThanOrEqual(2)
      expect(decodeJwt(s.token)).toMatchObject({ sub: MAYA.id, org: DEMO_ORG, demo: true, typ: 'session' })
      expect(s.user).toMatchObject({ id: MAYA.id, publicDemo: true })
      const me = await call('api/auth/me.ts', { bearer: s.token })
      expect(me.statusCode).toBe(200)
      expect(me.body).toMatchObject({ id: MAYA.id, publicDemo: true })
    })

    it('writes nothing to the shared organisation (no last_login, no audit row)', async () => {
      const before = await q(`SELECT last_login FROM users WHERE id = $1`, [MAYA.id])
      const audits = await q(`SELECT count(*)::int AS n FROM audit_log WHERE org_id = $1`, [DEMO_ORG])
      await demoSession(MAYA.id)
      expect(await q(`SELECT last_login FROM users WHERE id = $1`, [MAYA.id])).toEqual(before)
      expect(await q(`SELECT count(*)::int AS n FROM audit_log WHERE org_id = $1`, [DEMO_ORG])).toEqual(audits)
    })

    it('refuses users outside the demo, Nexus staff, unknown ids and malformed input', async () => {
      const outsider = (await q(`SELECT id FROM users WHERE email = 'trial@aeiforo-labs.example'`))[0].id as string
      const operator = (await q(`SELECT id FROM users WHERE email = 'ops@aeiforo.com'`))[0].id as string
      for (const userId of [outsider, operator, crypto.randomUUID()]) {
        const r = await invoke(await demoRoute(), { method: 'POST', body: { userId }, ip: ip() })
        expect(r.statusCode, userId).toBe(404)
        expect(r.body.code).toBe('demo_persona_not_found')
        expect(r.body.token).toBeUndefined()
      }
      const bad = await invoke(await demoRoute(), { method: 'POST', body: { userId: 'admin@aeiforo.com' }, ip: ip() })
      expect(bad.statusCode).toBe(400)
    })

    it('a demo operator in the demo organisation would still not be a persona', async () => {
      await q(`INSERT INTO platform_operators (user_id, granted_by) VALUES ($1, 'test') ON CONFLICT DO NOTHING`, [
        TL.id,
      ])
      try {
        const list = await invoke(await demoRoute(), { ip: ip() })
        expect((list.body.personas as Array<{ id: string }>).map((p) => p.id)).not.toContain(TL.id)
        const r = await invoke(await demoRoute(), { method: 'POST', body: { userId: TL.id }, ip: ip() })
        expect(r.statusCode).toBe(404)
      } finally {
        await q(`DELETE FROM platform_operators WHERE user_id = $1`, [TL.id])
      }
    })

    it('is rate-limited per IP (20 per 10 minutes)', async () => {
      const handler = await demoRoute()
      const from = '10.66.0.1'
      for (let i = 0; i < 20; i++) {
        const r = await invoke(handler, { method: 'POST', body: { userId: MAYA.id }, ip: from })
        expect(r.statusCode).toBe(200)
      }
      const r = await invoke(handler, { method: 'POST', body: { userId: MAYA.id }, ip: from })
      expect(r.statusCode).toBe(429)
    })
  })

  describe('every non-GET route refuses a demo principal (route-registry walk)', () => {
    it('403 demo_read_only everywhere except the allow-list; operators stay 403', async () => {
      const { DEMO_READ_ONLY_ALLOWLIST, allowedWhenReadOnly } = await import('../../../server/auth/principal')
      const token = (await demoSession(ADMIN.id)).token
      const tvBefore = await tokenVersion(ADMIN.id)
      const refused: string[] = []
      const allowed: string[] = []
      const problems: string[] = []
      const sessionless: string[] = []
      for (const f of ROUTE_FILES) {
        const handler = await mod(rel(f))
        const meta = (handler as unknown as { meta?: Meta }).meta
        expect(meta, rel(f)).toBeDefined()
        for (const e of meta!.endpoints) {
          if (e.method === 'GET' || e.method === 'HEAD' || e.auth === 'cron') continue
          const url = urlOf(f)
          const name = `${e.method} ${url}`
          if (e.auth === 'public' && SESSIONLESS_PUBLIC.has(name)) {
            sessionless.push(name)
            continue
          }
          const r = await invoke(handler, { method: e.method, url, bearer: token, body: {}, ip: ip() })
          if (allowedWhenReadOnly({ method: e.method, url }, 'public_demo')) {
            allowed.push(name)
            if (r.statusCode === 403 && r.body.code === 'demo_read_only')
              problems.push(`${name}: allow-listed but refused`)
            continue
          }
          const operatorOnly = e.auth === 'operator' || e.permissions.some((p) => p.startsWith('platform.'))
          const ok = r.statusCode === 403 && (r.body.code === 'demo_read_only' || operatorOnly)
          if (ok) refused.push(name)
          else problems.push(`${name}: ${r.statusCode} ${String(r.body.code)}`)
        }
      }
      expect(problems).toEqual([])
      // The allow-list is the token refresh and the read-only room token, and every entry was exercised.
      expect(DEMO_READ_ONLY_ALLOWLIST.map((a) => a.path).sort()).toEqual(['/api/auth/refresh', '/api/liveblocks-auth'])
      expect(allowed.sort()).toEqual(['POST /api/auth/refresh', 'POST /api/liveblocks-auth'])
      expect([...SESSIONLESS_PUBLIC].filter((n) => !sessionless.includes(n))).toEqual([])
      // Explicitly: none of these may ever be open to a demo session. (The live-collaboration
      // room token is allowed, but read-only: see 'live collaboration' below.)
      for (const must of [
        'DELETE /api/auth/sessions',
        'POST /api/auth/mfa/enroll',
        'POST /api/auth/mfa/disable',
        'POST /api/invitations',
        'POST /api/admin/api-keys',
        'POST /api/admin/sso',
        'PUT /api/users',
        'PUT /api/user-locale',
        'POST /api/notifications',
        'POST /api/billing',
        'POST /api/workflow',
        'POST /api/reports',
        'POST /api/org',
        'POST /api/ai/draft',
        'POST /api/ai/extract-evidence',
      ])
        expect(refused, must).toContain(must)
      expect(refused.length).toBeGreaterThan(60)
      expect(await tokenVersion(ADMIN.id)).toBe(tvBefore)
    }, 120_000)
  })

  describe('sessions in the demo', () => {
    it('sign out everywhere is refused and leaves the shared persona’s sessions alive', async () => {
      const visitorA = (await demoSession(TL.id)).token
      const visitorB = (await demoSession(TL.id)).token
      const before = await tokenVersion(TL.id)
      const r = await call('api/auth/sessions.ts', { method: 'DELETE', url: '/api/auth/sessions', bearer: visitorA })
      expect(r.statusCode).toBe(403)
      expect(r.body.code).toBe('demo_read_only')
      expect(r.body.error).toMatch(/read-only demo/)
      expect(await tokenVersion(TL.id)).toBe(before)
      expect((await call('api/auth/me.ts', { bearer: visitorB })).statusCode).toBe(200)
    })

    it('refresh works and returns another 2-hour demo session; capped 12 hours after the click', async () => {
      const s = await demoSession(MAYA.id)
      const r = await call('api/auth/refresh.ts', { method: 'POST', url: '/api/auth/refresh', bearer: s.token })
      expect(r.statusCode, JSON.stringify(r.body)).toBe(200)
      expect(decodeJwt(r.body.token as string)).toMatchObject({ demo: true, sub: MAYA.id })
      const hours = (new Date(r.body.expiresAt as string).getTime() - Date.now()) / 3_600_000
      expect(hours).toBeLessThanOrEqual(2)
      const posted = await call('api/org.ts', {
        method: 'POST',
        url: '/api/org',
        bearer: r.body.token as string,
        body: { action: 'create-entity', name: 'X' },
      })
      expect(posted.body.code).toBe('demo_read_only')

      const { signSession } = await import('../../../server/auth/tokens')
      const old = await signSession({
        sub: MAYA.id,
        org: DEMO_ORG,
        email: MAYA.email,
        org_region: 'us',
        tv: await tokenVersion(MAYA.id),
        authAt: Math.floor(Date.now() / 1000) - 13 * 3600,
        demo: true,
      })
      const late = await call('api/auth/refresh.ts', { method: 'POST', url: '/api/auth/refresh', bearer: old.token })
      expect(late.statusCode).toBe(401)
      expect(late.body.code).toBe('reauth_required')
    })

    it('a password sign-in to the demo organisation is read-only too, in the caller’s language', async () => {
      const token = await passwordLogin(ADMIN.email)
      const r = await call('api/org.ts', {
        method: 'POST',
        url: '/api/org',
        bearer: token,
        body: { action: 'create-entity', name: 'X' },
        lang: 'zh-CN',
      })
      expect(r.statusCode).toBe(403)
      expect(r.body.code).toBe('demo_read_only')
      expect(r.body.error).toBe('这是只读演示环境。开始 90 天免费试用，即可用您自己的数据使用 Nexus。')
      const me = await call('api/auth/me.ts', { bearer: token })
      expect(me.body.publicDemo).toBe(true)
      const billing = await call('api/billing.ts', { bearer: token })
      expect(billing.statusCode).toBe(200)
      expect(billing.body.canRequest).toBe(false)
    })

    it('a demo-button token stays read-only even if the organisation stops being the demo', async () => {
      const token = (await demoSession(ADMIN.id)).token
      await q(`UPDATE organisations SET is_public_demo = false WHERE id = $1`, [DEMO_ORG])
      try {
        const r = await call('api/footnotes.ts', { method: 'POST', url: '/api/footnotes', bearer: token, body: {} })
        expect(r.body.code).toBe('demo_read_only')
        expect((await call('api/auth/me.ts', { bearer: token })).body.publicDemo).toBe(true)
      } finally {
        await q(`UPDATE organisations SET is_public_demo = true WHERE id = $1`, [DEMO_ORG])
      }
    })

    it('an API key and a SCIM token of the demo organisation cannot write', async () => {
      const raw = `aei_${crypto.randomBytes(24).toString('hex')}`
      const hash = crypto.createHash('sha256').update(raw).digest('hex')
      await q(`INSERT INTO api_keys (org_id, name, token_hash, prefix, scopes) VALUES ($1, 'demo', $2, 'aei_', $3)`, [
        DEMO_ORG,
        hash,
        JSON.stringify(['data.upload', 'dashboard.view']),
      ])
      const r = await call('api/activity-data.ts', { method: 'POST', url: '/api/activity-data', bearer: raw, body: {} })
      expect(r.statusCode).toBe(403)
      expect(r.body.code).toBe('demo_read_only')

      const scim = `scim_${crypto.randomBytes(24).toString('hex')}`
      await q(`INSERT INTO scim_tokens (org_id, token_hash, prefix) VALUES ($1, $2, 'scim_')`, [
        DEMO_ORG,
        crypto.createHash('sha256').update(scim).digest('hex'),
      ])
      const s = await call('api/scim/v2/Users/index.ts', {
        method: 'POST',
        url: '/api/scim/v2/Users',
        bearer: scim,
        body: { userName: 'x@demo.example' },
      })
      expect(s.statusCode).toBe(403)
      expect(await q(`SELECT 1 FROM users WHERE email = 'x@demo.example'`)).toEqual([])
    })
  })

  describe('reads in the demo', () => {
    it('every GET answers without refusing the demo and writes nothing', async () => {
      // Watch every table (the rate limiter and API-key bookkeeping excepted).
      await q(`CREATE TABLE IF NOT EXISTS _demo_writes (tbl TEXT, op TEXT)`)
      await q(`ALTER TABLE _demo_writes ENABLE ROW LEVEL SECURITY`)
      await q(`CREATE OR REPLACE FUNCTION _note_demo_write() RETURNS trigger LANGUAGE plpgsql AS $$
               BEGIN INSERT INTO _demo_writes VALUES (TG_TABLE_NAME, TG_OP); RETURN NULL; END $$`)
      await q(`DO $$ DECLARE r record; BEGIN
                 FOR r IN SELECT tablename FROM pg_tables WHERE schemaname = 'public'
                   AND tablename NOT IN ('_demo_writes', 'rate_limit_buckets', 'api_keys', 'schema_migrations') LOOP
                   EXECUTE format('CREATE TRIGGER _note_demo_write AFTER INSERT OR UPDATE OR DELETE ON %I
                                   FOR EACH ROW EXECUTE FUNCTION _note_demo_write()', r.tablename);
                 END LOOP; END $$`)
      try {
        // A section whose stored stale flag disagrees with its citations: reading the report
        // reconciles it, which writes for an ordinary organisation and must not in the demo.
        const report = (await q(`SELECT id FROM reports WHERE org_id = $1 LIMIT 1`, [DEMO_ORG]))[0]?.id as string
        expect(report).toBeTruthy()
        await q(`UPDATE report_sections SET stale = true WHERE report_id = $1`, [report])
        await q(`DELETE FROM _demo_writes`)

        const admin = (await demoSession(ADMIN.id)).token
        const maya = (await demoSession(MAYA.id)).token
        const failures: string[] = []
        let served = 0
        for (const token of [admin, maya]) {
          for (const f of ROUTE_FILES) {
            const handler = await mod(rel(f))
            const meta = (handler as unknown as { meta: Meta }).meta
            if (!meta.endpoints.some((e) => e.method === 'GET' && e.auth !== 'cron' && e.auth !== 'public')) continue
            if (rel(f) === 'api/admin/export.ts') continue // streams a ZIP to a real response
            const r = await invoke(handler, { url: urlOf(f), bearer: token, ip: ip() })
            if (r.body.code === 'demo_read_only' || r.statusCode >= 500)
              failures.push(`GET ${urlOf(f)}: ${r.statusCode} ${String(r.body.code)}`)
            else if (r.statusCode === 200) served++
          }
          for (const view of ['detail', 'sources', 'preview', 'history']) {
            const r = await call('api/reports/index.ts', {
              url: '/api/reports',
              bearer: token,
              query: { view, id: report },
            })
            if (r.statusCode >= 500 || r.body.code === 'demo_read_only')
              failures.push(`reports ${view}: ${r.statusCode}`)
          }
          for (const view of ['my-assignments', 'entities', 'periods', 'members', 'notifications']) {
            const r = await call('api/org.ts', { url: '/api/org', bearer: token, query: { view } })
            if (r.statusCode >= 500 || r.body.code === 'demo_read_only') failures.push(`org ${view}: ${r.statusCode}`)
          }
          const tasks = await call('api/workflow/index.ts', { url: '/api/workflow', bearer: token, query: {} })
          if (tasks.statusCode >= 500) failures.push(`workflow tasks: ${tasks.statusCode}`)
        }
        expect(failures).toEqual([])
        expect(served).toBeGreaterThan(30)
        const detail = await call('api/reports/index.ts', {
          url: '/api/reports',
          bearer: admin,
          query: { view: 'detail', id: report },
        })
        expect(detail.statusCode, JSON.stringify(detail.body).slice(0, 300)).toBe(200)
        expect(await q(`SELECT tbl, op FROM _demo_writes`)).toEqual([])
        expect(
          (await q(`SELECT bool_and(stale) AS all_stale FROM report_sections WHERE report_id = $1`, [report]))[0],
        ).toEqual({ all_stale: true })
      } finally {
        await q(`DO $$ DECLARE r record; BEGIN
                   FOR r IN SELECT event_object_table AS t FROM information_schema.triggers
                     WHERE trigger_name = '_note_demo_write' LOOP
                     EXECUTE format('DROP TRIGGER IF EXISTS _note_demo_write ON %I', r.t);
                   END LOOP; END $$`)
        await q(`DROP TABLE IF EXISTS _demo_writes`)
      }
    }, 180_000)
  })

  describe('expired trials are unchanged', () => {
    it('a write answers 402 trial_expired; the trial allow-list still works', async () => {
      const token = await passwordLogin('expired@aeiforo-ventures.example')
      const r = await call('api/org.ts', {
        method: 'POST',
        url: '/api/org',
        bearer: token,
        body: { action: 'create-entity', name: 'X' },
      })
      expect(r.statusCode).toBe(402)
      expect(r.body).toMatchObject({ code: 'trial_expired', trialEndsAt: expect.any(String) })
      const locale = await call('api/user-locale.ts', {
        method: 'PUT',
        url: '/api/user-locale',
        bearer: token,
        body: { locale: 'en' },
      })
      expect(locale.statusCode).toBe(200)
      expect((await call('api/auth/me.ts', { bearer: token })).body.publicDemo).toBe(false)
    })
  })
  describe('live collaboration', () => {
    it('a demo session gets read-only room access; an ordinary session full access', async () => {
      lb.grants.length = 0
      const demo = (await demoSession(ADMIN.id)).token
      const r = await call('api/liveblocks-auth.ts', { method: 'POST', url: '/api/liveblocks-auth', bearer: demo })
      expect(r.statusCode, JSON.stringify(r.body)).toBe(200)
      expect(lb.grants).toEqual([{ pattern: `nexus:${DEMO_ORG}:*`, access: 'read' }])

      lb.grants.length = 0
      await q(`UPDATE organisations SET is_public_demo = false WHERE id = $1`, [DEMO_ORG])
      try {
        const token = await passwordLogin(ADMIN.email)
        const full = await call('api/liveblocks-auth.ts', {
          method: 'POST',
          url: '/api/liveblocks-auth',
          bearer: token,
        })
        expect(full.statusCode, JSON.stringify(full.body)).toBe(200)
        expect(lb.grants).toEqual([{ pattern: `nexus:${DEMO_ORG}:*`, access: 'full' }])
      } finally {
        await q(`UPDATE organisations SET is_public_demo = true WHERE id = $1`, [DEMO_ORG])
      }
    })
  })
})
