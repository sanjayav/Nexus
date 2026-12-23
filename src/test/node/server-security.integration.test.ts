/**
 * Server security follow-up — real handlers on throwaway Postgres databases.
 *
 *   NEXUS_TEST_PG_URL=postgresql://<you>@localhost:5432/postgres npm run test:pg
 *
 * One regression test per finding, with low-privilege personas of the demo
 * organisation (maya@ data_contributor, entity-scoped; aud@ auditor; fm@
 * plant_manager, entity-scoped with analytics.view):
 *   - /api/dashboard returns audit entries only with audit.view, never IPs;
 *   - assignment comments follow the assignment's entity scope (view + add);
 *   - the anomaly scan and peer values stay inside the caller's entity scope;
 *   - the user directory hides account activity from non-admins;
 *   - SSO: the callback redirect carries a one-time code, never a session;
 *     the code is single use, short-lived and bound to the browser cookie;
 *   - public tokens route to their organisation's region database through the
 *     control-plane index (and repair a missing entry);
 *   - public registry entries answer in the request's Accept-Language;
 *   - server-provided names (integrations, disclosures, GRI sections) come in
 *     Chinese where the catalogue or the framework seed carries Chinese;
 *   - the signed-in report list still answers beside the public report views;
 *   - the anomaly scan returns each anomaly's triage state, and triage is
 *     limited to anomalies the caller can see;
 *   - /api/health matches shared/contracts/system.ts.
 */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest'
import { createHash } from 'node:crypto'
import { pgDescribe, createTestDb, invoke, PG_ADMIN_URL, type CallInit, type Query, type TestDb } from './pgHarness'

const workos = vi.hoisted(() => ({ email: 'admin@aeiforo.com', connectionId: 'conn_it' }))
vi.mock('@workos-inc/node', () => ({
  WorkOS: class {
    sso = {
      getProfileAndToken: async () => ({
        profile: { connectionId: workos.connectionId, email: workos.email, firstName: null, lastName: null },
      }),
      getAuthorizationUrl: ({ state }: { state: string }) => `https://api.workos.test/sso/authorize?state=${state}`,
    }
  },
}))

const DEMO_ORG = '00000000-0000-0000-0000-000000000001'
const U = {
  admin: { sub: '00000000-0000-0000-0000-000000000100', email: 'admin@aeiforo.com' },
  fm: { sub: '00000000-0000-0000-0000-000000000102', email: 'fm@aeiforo.com' },
  maya: { sub: '00000000-0000-0000-0000-000000000201', email: 'maya@aeiforo.com' },
  aud: { sub: '00000000-0000-0000-0000-000000000202', email: 'aud@aeiforo.com' },
}
type Persona = keyof typeof U

const routes = {
  dashboard: () => import('../../../api/dashboard/index'),
  org: () => import('../../../api/org'),
  users: () => import('../../../api/users/index'),
  me: () => import('../../../api/auth/me'),
  ssoCallback: () => import('../../../api/auth/sso/callback'),
  ssoExchange: () => import('../../../api/auth/sso/exchange'),
  reports: () => import('../../../api/reports/index'),
  connections: () => import('../../../api/connectors/connections'),
  workflow: () => import('../../../api/workflow/index'),
  health: () => import('../../../api/health'),
}
type RouteName = keyof typeof routes
const call = async (r: RouteName, init: CallInit = {}) => invoke((await routes[r]()).default, init)

let db: TestDb
let q: Query
const tokens = {} as Record<Persona, string>
let ipN = 0
const ip = () => `10.9.${Math.floor(++ipN / 250)}.${ipN % 250}`
const sha256 = (v: string) => createHash('sha256').update(v, 'utf8').digest('hex')

/** Entities in the subtrees of a user's memberships. */
async function subtreeOf(userId: string): Promise<Set<string>> {
  const rows = await q(
    `
    WITH RECURSIVE sub AS (
      SELECT e.id FROM org_members m JOIN org_entities e ON e.id = m.entity_id AND e.org_id = m.org_id
       WHERE m.org_id = $1 AND m.user_id = $2
      UNION SELECT c.id FROM org_entities c JOIN sub ON c.parent_id = sub.id
    ) SELECT id FROM sub`,
    [DEMO_ORG, userId],
  )
  return new Set(rows.map((r) => String(r.id)))
}

pgDescribe('server security follow-up (real Postgres)', () => {
  beforeAll(async () => {
    db = await createTestDb('sec')
    q = db.q
    const { signToken } = await import('../../../server/auth/tokens')
    for (const [k, v] of Object.entries(U))
      tokens[k as Persona] = await signToken({ sub: v.sub, org: DEMO_ORG, email: v.email, org_region: 'us' })
  }, 240_000)
  afterAll(async () => {
    await db.close()
  })

  // ── /api/dashboard ────────────────────────────────────────────────────────
  describe('GET /api/dashboard', () => {
    beforeAll(async () => {
      await q(
        `INSERT INTO audit_log (org_id, user_id, action, resource_type, resource_id, details, ip_address)
               VALUES ($1, $2, 'user.update', 'user', $2, '{"field":"name"}'::jsonb, '203.0.113.9')`,
        [DEMO_ORG, U.admin.sub],
      )
    })

    it('needs dashboard.view (route metadata)', async () => {
      const mod = await routes.dashboard()
      expect(mod.default.meta.endpoints.map((e) => e.permissions)).toEqual([['dashboard.view']])
    })

    it('a data contributor (no audit.view) gets the overview without audit entries', async () => {
      const r = await call('dashboard', { bearer: tokens.maya })
      expect(r.statusCode, JSON.stringify(r.body)).toBe(200)
      expect(r.body.kpi).toBeTypeOf('object')
      expect(r.body.recentActivity).toEqual([])
      expect(JSON.stringify(r.body)).not.toContain('203.0.113.9')
    })

    it('an auditor (audit.view) gets the latest entries, without IP addresses or emails', async () => {
      const r = await call('dashboard', { bearer: tokens.aud })
      expect(r.statusCode).toBe(200)
      const entries = r.body.recentActivity as Array<Record<string, unknown>>
      expect(entries.length).toBeGreaterThan(0)
      expect(entries.length).toBeLessThanOrEqual(10)
      expect(entries.some((e) => e.action === 'user.update')).toBe(true)
      for (const e of entries) {
        expect(e).not.toHaveProperty('ip_address')
        expect(e).not.toHaveProperty('user_email')
      }
    })
  })

  // ── /api/org registries ─────────────────────────────────────────────────
  describe('/api/org entity scope', () => {
    let hidden = ''
    let own = ''
    let mayaScope = new Set<string>()

    beforeAll(async () => {
      mayaScope = await subtreeOf(U.maya.sub)
      expect(mayaScope.size).toBeGreaterThan(0)
      const outside = await q(
        `
        SELECT id FROM question_assignments
         WHERE org_id = $1 AND entity_id IS NOT NULL AND NOT (entity_id = ANY($2::uuid[]))
           AND assignee_user_id IS DISTINCT FROM $3::uuid AND lower(coalesce(assignee_email, '')) <> $4
           AND reviewer_user_id IS DISTINCT FROM $3::uuid AND approver_user_id IS DISTINCT FROM $3::uuid
         LIMIT 1`,
        [DEMO_ORG, [...mayaScope], U.maya.sub, U.maya.email],
      )
      hidden = String(outside[0].id)
      own = String(
        (
          await q(`SELECT id FROM question_assignments WHERE org_id = $1 AND lower(assignee_email) = $2 LIMIT 1`, [
            DEMO_ORG,
            U.maya.email,
          ])
        )[0].id,
      )
      const c = await call('org', {
        method: 'POST',
        bearer: tokens.admin,
        body: { action: 'add-comment', assignment_id: hidden, body: 'Board-only remark on another unit' },
      })
      expect(c.statusCode, JSON.stringify(c.body)).toBe(201)
    })

    it('comments: an entity-scoped contributor cannot read a thread outside her scope (404)', async () => {
      const r = await call('org', { bearer: tokens.maya, query: { view: 'comments', assignment_id: hidden } })
      expect(r.statusCode).toBe(404)
      expect(JSON.stringify(r.body)).not.toContain('Board-only remark')
    })

    it('comments: the same thread is readable org-wide (admin) and her own threads stay readable', async () => {
      const admin = await call('org', { bearer: tokens.admin, query: { view: 'comments', assignment_id: hidden } })
      expect(admin.statusCode).toBe(200)
      expect(JSON.stringify(admin.body)).toContain('Board-only remark')
      const mine = await call('org', { bearer: tokens.maya, query: { view: 'comments', assignment_id: own } })
      expect(mine.statusCode).toBe(200)
    })

    it('comments: she cannot post into a thread outside her scope (404), but can on her own', async () => {
      const out = await call('org', {
        method: 'POST',
        bearer: tokens.maya,
        body: { action: 'add-comment', assignment_id: hidden, body: 'x' },
      })
      expect(out.statusCode).toBe(404)
      const ok = await call('org', {
        method: 'POST',
        bearer: tokens.maya,
        body: { action: 'add-comment', assignment_id: own, body: 'Meter reading attached' },
      })
      expect(ok.statusCode, JSON.stringify(ok.body)).toBe(201)
    })

    it('anomaly scan: an entity-scoped plant manager sees only her subtree, suppressions included', async () => {
      const fmScope = await subtreeOf(U.fm.sub)
      const outside = await q(
        `
        SELECT id FROM question_assignments
         WHERE org_id = $1 AND status IN ('submitted','reviewed','approved') AND NOT (entity_id = ANY($2::uuid[]))
           AND reviewer_user_id IS DISTINCT FROM $3::uuid AND approver_user_id IS DISTINCT FROM $3::uuid
         LIMIT 1`,
        [DEMO_ORG, [...fmScope], U.fm.sub],
      )
      await q(
        `INSERT INTO anomaly_suppressions (org_id, assignment_id, anomaly_type, reason, suppressed_by)
               VALUES ($1, $2, 'yoy_spike', 'Plant shutdown in Q2', $3)`,
        [DEMO_ORG, outside[0].id, U.admin.sub],
      )

      const fm = await call('org', { bearer: tokens.fm, query: { view: 'anomaly-scan', include_suppressed: '1' } })
      expect(fm.statusCode, JSON.stringify(fm.body)).toBe(200)
      const fmRows = fm.body.anomalies as Array<{ entity_id: string; assignment_id: string }>
      for (const a of fmRows) expect(fmScope.has(a.entity_id), `anomaly on ${a.entity_id}`).toBe(true)
      expect(fmRows.some((a) => a.assignment_id === outside[0].id)).toBe(false)
      expect((fm.body.summary as { suppressed_total: number }).suppressed_total).toBe(0)

      const admin = await call('org', {
        bearer: tokens.admin,
        query: { view: 'anomaly-scan', include_suppressed: '1' },
      })
      expect(admin.statusCode).toBe(200)
      expect((admin.body.summary as { suppressed_total: number }).suppressed_total).toBeGreaterThanOrEqual(1)
    })

    it('peer values (historical-reference): a contributor only sees units inside her scope', async () => {
      // A disclosure with values in units outside maya's scope.
      const row = (
        await q(
          `
        SELECT qa.questionnaire_item_id, qa.gri_code FROM question_assignments qa
         WHERE qa.org_id = $1 AND qa.status IN ('approved','reviewed','submitted') AND qa.value IS NOT NULL
           AND qa.response_type <> 'narrative' AND NOT (qa.entity_id = ANY($2::uuid[]))
         LIMIT 1`,
          [DEMO_ORG, [...mayaScope]],
        )
      )[0]
      const entity = [...mayaScope][0]
      const query = {
        view: 'historical-reference',
        questionnaire_item_id: String(row.questionnaire_item_id),
        entity_id: entity,
      }
      const admin = await call('org', { bearer: tokens.admin, query })
      expect(admin.statusCode, JSON.stringify(admin.body)).toBe(200)
      expect((admin.body.peers as unknown[]).length).toBeGreaterThan(0)
      const maya = await call('org', { bearer: tokens.maya, query })
      expect(maya.statusCode).toBe(200)
      for (const p of maya.body.peers as Array<{ entity_id: string }>) expect(mayaScope.has(p.entity_id)).toBe(true)
      expect((maya.body.peers as unknown[]).length).toBeLessThan((admin.body.peers as unknown[]).length)
    })
  })

  // ── /api/users ─────────────────────────────────────────────────────────────
  describe('GET /api/users', () => {
    beforeAll(async () => {
      await q(`UPDATE users SET last_login = now() WHERE id = $1`, [U.admin.sub])
    })

    it('every member gets the directory; account activity only with admin.users', async () => {
      const maya = await call('users', { bearer: tokens.maya })
      expect(maya.statusCode).toBe(200)
      const rows = maya.body as unknown as Array<Record<string, unknown>>
      expect(rows.length).toBeGreaterThan(3)
      for (const u of rows) {
        expect(u.last_login).toBeNull()
        expect(u.created_at).toBeNull()
        expect(u.email).toBeTypeOf('string')
      }
      const admin = await call('users', { bearer: tokens.admin })
      const me = (admin.body as unknown as Array<Record<string, unknown>>).find((u) => u.id === U.admin.sub)
      expect(me?.last_login).not.toBeNull()
    })
  })

  // ── SSO hand-off ───────────────────────────────────────────────────────────
  describe('SSO callback → one-time exchange code', () => {
    const cookieOf = (setCookie: string | undefined) => (setCookie ?? '').split(';')[0]
    let newSsoState: (connectionId: string) => Promise<{ state: string; nonce: string }>

    beforeAll(async () => {
      process.env.WORKOS_API_KEY = 'sk_test_integration'
      process.env.WORKOS_CLIENT_ID = 'client_integration'
      await q(
        `INSERT INTO sso_connections (org_id, provider, connection_id, domain, is_active, auto_provision)
               VALUES ($1, 'workos', 'conn_it', 'aeiforo.com', true, false)
               ON CONFLICT (org_id) DO UPDATE SET connection_id = 'conn_it', is_active = true, auto_provision = false`,
        [DEMO_ORG],
      )
      ;({ newSsoState } = await import('../../../server/auth/sso'))
    })
    afterAll(() => {
      delete process.env.WORKOS_API_KEY
      delete process.env.WORKOS_CLIENT_ID
    })

    const callback = async (
      stateFor = 'conn_it',
      cookie: (nonce: string) => string | null = (n) => `nexus_sso_state=${n}`,
    ) => {
      const { state, nonce } = await newSsoState(stateFor)
      const c = cookie(nonce)
      return call('ssoCallback', { ip: ip(), query: { code: 'wos-auth-code', state }, headers: c ? { cookie: c } : {} })
    }

    async function signIn(
      email: string,
    ): Promise<{ code: string; cookie: string; location: string; setCookie: string }> {
      workos.email = email
      workos.connectionId = 'conn_it'
      const r = await callback()
      expect(r.statusCode, JSON.stringify(r.body)).toBe(302)
      const location = r.headers.location
      const code = new URL(location).searchParams.get('sso_code') ?? ''
      return { code, cookie: cookieOf(r.headers['set-cookie']), location, setCookie: r.headers['set-cookie'] }
    }
    const exchange = (code: string, cookie?: string, lang?: string) =>
      call('ssoExchange', { method: 'POST', ip: ip(), body: { code }, lang, headers: cookie ? { cookie } : {} })

    it('the redirect carries a one-time code and a binding cookie — never a session token', async () => {
      const s = await signIn(U.admin.email)
      expect(s.location.startsWith('http://localhost:5173/?sso_code=')).toBe(true)
      expect(s.location).not.toMatch(/sso_token|eyJ/)
      expect(s.code).toMatch(/^[A-Za-z0-9_-]{43}$/)
      expect(s.setCookie).toMatch(
        /^nexus_sso_binding=[A-Za-z0-9_-]{43}; Path=\/api\/auth\/sso; Max-Age=60; HttpOnly; SameSite=Lax/,
      )
      // Only hashes are stored.
      const stored = await q(
        `SELECT code_sha256, binding_sha256, expires_at - created_at AS ttl FROM sso_exchange_codes WHERE code_sha256 = $1`,
        [sha256(s.code)],
      )
      expect(stored).toHaveLength(1)
      expect(JSON.stringify(await q(`SELECT * FROM sso_exchange_codes`))).not.toContain(s.code)
      // Nothing was signed in yet: the session is issued by the exchange.
    })

    it('the callback refuses a state without the nonce cookie of the browser that started the sign-in (login CSRF)', async () => {
      workos.email = U.admin.email
      workos.connectionId = 'conn_it'
      const before = (await q(`SELECT count(*)::int AS n FROM sso_exchange_codes`))[0].n
      for (const cookie of [() => null, () => `nexus_sso_state=${'B'.repeat(43)}`, () => 'nexus_sso_state=short']) {
        const r = await callback('conn_it', cookie)
        expect(r.statusCode).toBe(400)
        expect(r.body.code).toBe('sso_state_invalid')
      }
      expect((await q(`SELECT count(*)::int AS n FROM sso_exchange_codes`))[0].n).toBe(before)
    })

    it("refuses a profile from another tenant's identity provider (cross-tenant takeover)", async () => {
      workos.email = U.admin.email
      workos.connectionId = 'conn_attacker'
      const before = (await q(`SELECT count(*)::int AS n FROM sso_exchange_codes`))[0].n
      const r = await callback('conn_it')
      expect(r.statusCode).toBe(403)
      expect(r.body.code).toBe('sso_connection_mismatch')
      expect((await q(`SELECT count(*)::int AS n FROM sso_exchange_codes`))[0].n).toBe(before)
      workos.connectionId = 'conn_it'
    })

    it('an admin cannot claim a connection id or domain that belongs to another organisation', async () => {
      const other = (await q(`SELECT id FROM organisations WHERE id <> $1 ORDER BY created_at LIMIT 1`, [DEMO_ORG]))[0]
        ?.id as string
      expect(other).toBeTruthy()
      await q(
        `INSERT INTO sso_connections (org_id, provider, connection_id, domain, is_active) VALUES ($1, 'workos', 'conn_other', 'other.example', true)
               ON CONFLICT (org_id) DO UPDATE SET connection_id = 'conn_other', domain = 'other.example'`,
        [other],
      )
      const admin = (await import('../../../api/admin/sso')).default
      for (const body of [{ connectionId: 'conn_other' }, { connectionId: 'conn_it', domain: 'OTHER.example' }]) {
        const r = await invoke(admin, { method: 'POST', bearer: tokens.admin, body })
        expect(r.statusCode, JSON.stringify(r.body)).toBe(409)
        expect(r.body.code).toBe('sso_connection_taken')
      }
      const own = await invoke(admin, {
        method: 'POST',
        bearer: tokens.admin,
        body: { connectionId: 'conn_it', domain: 'aeiforo.com', autoProvision: false },
      })
      expect(own.statusCode, JSON.stringify(own.body)).toBe(200)
      await q(`DELETE FROM sso_connections WHERE org_id = $1`, [other])
    })

    it('initiate binds the state to this browser with an HttpOnly nonce cookie', async () => {
      const r = await invoke((await import('../../../api/auth/sso/initiate')).default, {
        method: 'POST',
        ip: ip(),
        body: { connectionId: 'conn_it' },
      })
      expect(r.statusCode, JSON.stringify(r.body)).toBe(200)
      expect(r.headers['set-cookie']).toMatch(
        /^nexus_sso_state=[A-Za-z0-9_-]{43}; Path=\/api\/auth\/sso; Max-Age=600; HttpOnly; SameSite=Lax/,
      )
    })

    it('the exchange needs the cookie of the browser that came back from the IdP', async () => {
      const s = await signIn(U.admin.email)
      const none = await exchange(s.code)
      expect(none.statusCode).toBe(400)
      expect(none.body.code).toBe('sso_code_invalid')
      const other = await exchange(s.code, `nexus_sso_binding=${'A'.repeat(43)}`)
      expect(other.statusCode).toBe(400)
      // A failed attempt does not burn the code for its rightful browser.
      const ok = await exchange(s.code, s.cookie)
      expect(ok.statusCode, JSON.stringify(ok.body)).toBe(200)
    })

    it('swaps the code for the normal session payload once; the token works; a replay is refused', async () => {
      const s = await signIn(U.admin.email)
      const ok = await exchange(s.code, s.cookie)
      expect(ok.statusCode).toBe(200)
      expect(ok.body).toMatchObject({
        token: expect.any(String),
        expiresAt: expect.any(String),
        user: expect.objectContaining({ email: U.admin.email }),
      })
      expect(ok.headers['set-cookie']).toMatch(/^nexus_sso_binding=; Path=\/api\/auth\/sso; Max-Age=0/)
      const me = await call('me', { bearer: ok.body.token as string })
      expect(me.statusCode).toBe(200)
      const login = await q(
        `SELECT details FROM audit_log WHERE user_id = $1 AND action = 'auth.login' ORDER BY created_at DESC LIMIT 1`,
        [U.admin.sub],
      )
      expect(login[0].details).toMatchObject({ method: 'sso' })
      const replay = await exchange(s.code, s.cookie)
      expect(replay.statusCode).toBe(400)
      expect(replay.body.code).toBe('sso_code_invalid')
    })

    it('expires after 60 seconds', async () => {
      const s = await signIn(U.admin.email)
      await q(`UPDATE sso_exchange_codes SET expires_at = now() - interval '1 second' WHERE code_sha256 = $1`, [
        sha256(s.code),
      ])
      const r = await exchange(s.code, s.cookie, 'zh-CN')
      expect(r.statusCode).toBe(400)
      expect(r.body.error).toBe('该单点登录链接已失效或已被使用，请重新登录。')
    })

    it('an account deactivated between callback and exchange gets no session', async () => {
      const s = await signIn(U.maya.email)
      await q(`UPDATE users SET is_active = false WHERE id = $1`, [U.maya.sub])
      try {
        const r = await exchange(s.code, s.cookie)
        expect(r.statusCode).toBe(403)
        expect(r.body.code).toBe('account_deactivated')
      } finally {
        await q(`UPDATE users SET is_active = true WHERE id = $1`, [U.maya.sub])
      }
    })

    it('rejects a malformed code before touching the database', async () => {
      const r = await exchange('not-a-code')
      expect(r.statusCode).toBe(400)
      expect(r.body.code).toBe('invalid_body')
    })
  })

  // ── Public tokens → region ────────────────────────────────────────────────
  describe("public tokens route to the organisation's region database", () => {
    const CN_ORG = '00000000-0000-0000-0000-00000000c5e0'
    const VERIFY_TOKEN = 'cn-verify-token-0123456789ab'
    const UPLOAD_TOKEN = 'cn-assurance-upload-token-0123456789'
    let cnName = ''
    let cnQ: Query = async () => []
    let closeCn: () => Promise<void> = async () => {}

    beforeAll(async () => {
      // A second region database (cn) holding one organisation's data; the primary only knows its label.
      const pg = (await import('pg')).default
      cnName = `${db.name}_cn`
      const admin = new pg.Client({ connectionString: PG_ADMIN_URL })
      await admin.connect()
      await admin.query(`CREATE DATABASE ${cnName}`)
      await admin.end()
      const u = new URL(PG_ADMIN_URL!)
      u.pathname = `/${cnName}`
      const { migrate } = await import('../../../db/migrate')
      await migrate(u.toString())
      const cn = new pg.Client({ connectionString: u.toString() })
      await cn.connect()
      cnQ = async (text, params = []) => (await cn.query(text, params)).rows as Array<Record<string, unknown>>
      closeCn = async () => {
        await cn.end()
        const a = new pg.Client({ connectionString: PG_ADMIN_URL })
        await a.connect()
        await a.query(`DROP DATABASE IF EXISTS ${cnName} WITH (FORCE)`)
        await a.end()
      }
      process.env.DATABASE_URL_CN = u.toString()

      await q(
        `INSERT INTO organisations (id, name, slug, region) VALUES ($1, 'Control-plane label', 'cn-routing-it', 'cn')`,
        [CN_ORG],
      )
      await cnQ(
        `INSERT INTO organisations (id, name, slug, region) VALUES ($1, '区域路由测试集团', 'cn-routing-it', 'cn')`,
        [CN_ORG],
      )
      await cnQ(
        `INSERT INTO report_artifacts (org_id, framework_id, verification_token, pdf_sha256, is_draft)
                 VALUES ($1, 'gri', $2, $3, false)`,
        [CN_ORG, VERIFY_TOKEN, 'a'.repeat(64)],
      )
      await cnQ(
        `INSERT INTO assurance_requests (org_id, auditor_email, upload_token, status)
                 VALUES ($1, 'assurer@firm.example', $2, 'pending')`,
        [CN_ORG, UPLOAD_TOKEN],
      )
      const { indexPublicToken } = await import('../../../server/platform/publicTokens')
      await indexPublicToken('assurance_upload', UPLOAD_TOKEN, CN_ORG)
    }, 240_000)
    afterAll(async () => {
      delete process.env.DATABASE_URL_CN
      await closeCn()
    })

    it("migration 0505 indexed the primary's own tokens and keeps hashes only", async () => {
      const cols = await q(
        `SELECT column_name FROM information_schema.columns WHERE table_name = 'public_token_index' ORDER BY 1`,
      )
      expect(cols.map((c) => c.column_name)).toEqual(['created_at', 'kind', 'org_id', 'token_sha256'])
      const rls = await q(
        `SELECT relname, relrowsecurity FROM pg_class WHERE relname IN ('public_token_index', 'sso_exchange_codes') ORDER BY 1`,
      )
      expect(rls.every((r) => r.relrowsecurity === true)).toBe(true)
    })

    it('an unindexed token is found by scanning the regions, read from its region, and the index is repaired', async () => {
      expect(await q(`SELECT 1 FROM public_token_index WHERE token_sha256 = $1`, [sha256(VERIFY_TOKEN)])).toHaveLength(
        0,
      )
      const r = await call('reports', { ip: ip(), query: { view: 'verify', token: VERIFY_TOKEN } })
      expect(r.statusCode, JSON.stringify(r.body)).toBe(200)
      expect(r.body.organisation).toBe('区域路由测试集团')
      const idx = await q(`SELECT kind, org_id FROM public_token_index WHERE token_sha256 = $1`, [sha256(VERIFY_TOKEN)])
      expect(idx).toEqual([{ kind: 'report_verify', org_id: CN_ORG }])
    })

    it("an indexed token reads only its organisation's region (a primary row with the same token is ignored)", async () => {
      // A decoy on the primary with the same token: the index points at cn, so it is never read.
      await q(
        `INSERT INTO report_artifacts (org_id, framework_id, verification_token, pdf_sha256, is_draft)
               VALUES ($1, 'gri', $2, $3, false)`,
        [DEMO_ORG, VERIFY_TOKEN, 'b'.repeat(64)],
      )
      try {
        const r = await call('reports', { ip: ip(), query: { view: 'verify', token: VERIFY_TOKEN } })
        expect(r.statusCode).toBe(200)
        expect(r.body.organisation).toBe('区域路由测试集团')
      } finally {
        await q(`DELETE FROM report_artifacts WHERE verification_token = $1`, [VERIFY_TOKEN])
      }
    })

    it("the assurance provider's upload reaches a non-primary region (was: primary only → 404)", async () => {
      const body = {
        action: 'submit-assurance-statement',
        upload_token: UPLOAD_TOKEN,
        signed_by: 'Li Wei',
        opinion_type: 'limited',
      }
      const r = await call('org', { method: 'POST', ip: ip(), body })
      expect(r.statusCode, JSON.stringify(r.body)).toBe(200)
      const row = (await cnQ(`SELECT status, upload_token FROM assurance_requests WHERE org_id = $1`, [CN_ORG]))[0]
      expect(row).toMatchObject({ status: 'signed', upload_token: null })
      // The spent link leaves the index.
      expect(await q(`SELECT 1 FROM public_token_index WHERE token_sha256 = $1`, [sha256(UPLOAD_TOKEN)])).toHaveLength(
        0,
      )
      const replay = await call('org', { method: 'POST', ip: ip(), body })
      expect(replay.statusCode).toBe(404)
    })

    it("the backfill indexes a region's tokens on the control plane (idempotent)", async () => {
      const { backfillPublicTokenIndex } = await import('../../../server/platform/publicTokens')
      const { getDb } = await import('../../../server/platform/db')
      const extra = 'cn-share-link-token-0123456789abcdef'
      const artifact = (await cnQ(`SELECT id FROM report_artifacts WHERE org_id = $1 LIMIT 1`, [CN_ORG]))[0].id
      await cnQ(`INSERT INTO report_share_links (org_id, report_id, token) VALUES ($1, $2, $3)`, [
        CN_ORG,
        artifact,
        extra,
      ])
      const dry = await backfillPublicTokenIndex(getDb(), getDb('cn'), { apply: false })
      expect(dry).toMatchObject({ found: { report_verify: 1, report_share: 1, assurance_upload: 0 }, indexed: 0 })
      const first = await backfillPublicTokenIndex(getDb(), getDb('cn'), { apply: true })
      expect(first.indexed).toBe(1) // the verify token was already repaired above
      const again = await backfillPublicTokenIndex(getDb(), getDb('cn'), { apply: true })
      expect(again.indexed).toBe(0)
      const pub = await call('reports', { ip: ip(), query: { view: 'public', token: extra } })
      expect(pub.statusCode, JSON.stringify(pub.body)).toBe(200)
    })

    it('share links created in the app are indexed when issued', async () => {
      const art = await q(
        `INSERT INTO report_artifacts (org_id, framework_id, verification_token, pdf_sha256, is_draft)
                           VALUES ($1, 'gri', 'demo-verify-token-0123456789', $2, false) RETURNING id`,
        [DEMO_ORG, 'c'.repeat(64)],
      )
      const r = await call('reports', {
        method: 'POST',
        bearer: tokens.admin,
        body: { action: 'create-share-link', artifact_id: art[0].id },
      })
      expect(r.statusCode, JSON.stringify(r.body)).toBe(201)
      const idx = await q(`SELECT org_id FROM public_token_index WHERE kind = 'report_share' AND token_sha256 = $1`, [
        sha256(r.body.token as string),
      ])
      expect(idx).toEqual([{ org_id: DEMO_ORG }])
    })
  })

  // ── Server-provided names in Chinese ──────────────────────────────────────
  describe("server-provided names follow the caller's language", () => {
    const withLocale = async <T>(locale: string | null, fn: () => Promise<T>): Promise<T> => {
      const prev = await q(`SELECT locale FROM users WHERE id = $1`, [U.admin.sub])
      await q(`UPDATE users SET locale = $2 WHERE id = $1`, [U.admin.sub, locale])
      try {
        return await fn()
      } finally {
        await q(`UPDATE users SET locale = $2 WHERE id = $1`, [U.admin.sub, prev[0]?.locale ?? null])
      }
    }
    type Adapter = {
      id: string
      description: string
      descriptionZh: string | null
      apiKeyFields: Array<{ key: string; label: string; description?: string }> | null
      fieldMappings: Array<{ notes?: string }>
    }
    const hasHan = (v: unknown) => /[\u4e00-\u9fff]/.test(String(v))

    it('every integration has a Chinese description; connection-form labels and notes are localised', async () => {
      const zh = await withLocale('zh', () => call('connections', { bearer: tokens.admin }))
      expect(zh.statusCode, JSON.stringify(zh.body)).toBe(200)
      const adapters = zh.body.adapters as Adapter[]
      expect(adapters.length).toBe(10)
      expect(adapters.filter((a) => !hasHan(a.descriptionZh)).map((a) => a.id)).toEqual([])
      // Vendor console terms (Alibaba Cloud AccessKey, DingTalk AppKey/AppSecret) stay as the vendor writes them.
      const fields = adapters.flatMap((a) => (a.apiKeyFields ?? []).map((f) => ({ id: `${a.id}.${f.key}`, ...f })))
      expect(
        fields.filter((f) => !hasHan(f.label) && !/^(AccessKey|AppKey|AppSecret)/.test(f.label)).map((f) => f.id),
      ).toEqual([])
      expect(adapters.flatMap((a) => a.fieldMappings).filter((m) => m.notes !== undefined && !hasHan(m.notes))).toEqual(
        [],
      )
      expect(
        adapters.find((a) => a.id === 'snowflake')!.apiKeyFields!.find((f) => f.key === 'sqlTemplate'),
      ).toMatchObject({ label: 'SQL 模板' })

      const en = await withLocale('en', () => call('connections', { bearer: tokens.admin }))
      const snowflake = (en.body.adapters as Adapter[]).find((a) => a.id === 'snowflake')!
      expect(snowflake.apiKeyFields!.find((f) => f.key === 'sqlTemplate')).toMatchObject({ label: 'SQL template' })
      expect(snowflake.apiKeyFields!.every((f) => !('labelZh' in f))).toBe(true)
    })

    it('the questionnaire tree, question picker and reference panel carry the GRI Chinese section and disclosure names', async () => {
      const tree = await call('workflow', { bearer: tokens.admin, query: { view: 'tree', framework_id: 'gri' } })
      expect(tree.statusCode, JSON.stringify(tree.body)).toBe(200)
      const rows = tree.body as unknown as Array<Record<string, string | null>>
      expect(rows.length).toBeGreaterThan(0)
      expect(rows.filter((r) => !hasHan(r.section_zh) || !hasHan(r.subsection_zh) || !hasHan(r.line_item_zh))).toEqual(
        [],
      )

      const picker = await call('org', { bearer: tokens.admin, query: { view: 'questions', framework_id: 'gri' } })
      expect(picker.statusCode).toBe(200)
      expect(
        (picker.body as unknown as Array<Record<string, string | null>>).every(
          (r) => hasHan(r.section_zh) && hasHan(r.subsection_zh),
        ),
      ).toBe(true)

      const ref = await call('org', {
        bearer: tokens.admin,
        query: { view: 'historical-reference', questionnaire_item_id: String(rows[0].id) },
      })
      expect(ref.statusCode).toBe(200)
      expect(ref.body.meta).toMatchObject({ section_zh: expect.stringMatching(/[\u4e00-\u9fff]/) })
    })

    it('the anomaly scan names each disclosure in Chinese where the framework has it', async () => {
      const r = await call('org', { bearer: tokens.admin, query: { view: 'anomaly-scan' } })
      expect(r.statusCode, JSON.stringify(r.body)).toBe(200)
      const list = r.body.anomalies as Array<{ line_item_zh: string | null }>
      expect(list.length).toBeGreaterThan(0)
      for (const a of list) expect(a).toHaveProperty('line_item_zh')
      expect(list.some((a) => hasHan(a.line_item_zh))).toBe(true)
    })
  })

  // ── Signed-in report list beside the public views ──────────────────────────
  describe('GET /api/reports?view=list', () => {
    it('answers a signed-in caller (the public views share the route)', async () => {
      const r = await call('reports', { bearer: tokens.admin, query: { view: 'list' } })
      expect(r.statusCode, JSON.stringify(r.body)).toBe(200)
      expect(Array.isArray(r.body.reports)).toBe(true)
      expect((r.body.reports as unknown[]).length).toBeGreaterThan(0)
    })
    it('refuses an anonymous caller without failing', async () => {
      const r = await call('reports', { ip: ip(), query: { view: 'list' } })
      expect(r.statusCode).toBe(401)
    })
  })

  // ── Anomaly triage ─────────────────────────────────────────────────────────
  describe('anomaly triage state', () => {
    it('update-anomaly-status is returned by the next scan; never-triaged anomalies are open', async () => {
      const scan = await call('org', { bearer: tokens.admin, query: { view: 'anomaly-scan' } })
      const list = scan.body.anomalies as Array<{
        id: string
        triage_status: string
        triage_note: string | null
        triage_changed_at: string | null
      }>
      expect(list.length).toBeGreaterThan(1)
      expect(
        list.every((a) => a.triage_status === 'open' && a.triage_note === null && a.triage_changed_at === null),
      ).toBe(true)
      const target = list[0].id
      const upd = await call('org', {
        method: 'POST',
        bearer: tokens.admin,
        body: {
          action: 'update-anomaly-status',
          anomaly_key: target,
          status: 'investigating',
          note: '与上年口径不一致，核对中',
        },
      })
      expect(upd.statusCode, JSON.stringify(upd.body)).toBe(200)
      const again = await call('org', { bearer: tokens.admin, query: { view: 'anomaly-scan' } })
      const hit = (again.body.anomalies as typeof list).find((a) => a.id === target)!
      expect(hit).toMatchObject({ triage_status: 'investigating', triage_note: '与上年口径不一致，核对中' })
      expect(hit.triage_changed_at).toMatch(/^\d{4}-\d{2}-\d{2}T/)
    })

    it('triage is limited to anomalies on assignments the caller can see', async () => {
      const fmScope = await subtreeOf(U.fm.sub)
      const outside = await q(
        `
        SELECT id FROM question_assignments
         WHERE org_id = $1 AND entity_id IS NOT NULL AND NOT (entity_id = ANY($2::uuid[]))
           AND assignee_user_id IS DISTINCT FROM $3::uuid AND lower(coalesce(assignee_email, '')) <> $4
           AND reviewer_user_id IS DISTINCT FROM $3::uuid AND approver_user_id IS DISTINCT FROM $3::uuid
         LIMIT 1`,
        [DEMO_ORG, [...fmScope], U.fm.sub, U.fm.email],
      )
      const r = await call('org', {
        method: 'POST',
        bearer: tokens.fm,
        body: {
          action: 'update-anomaly-status',
          anomaly_key: `${String(outside[0].id)}|yoy_spike`,
          status: 'dismissed',
        },
      })
      expect(r.statusCode).toBe(404)
      const bad = await call('org', {
        method: 'POST',
        bearer: tokens.admin,
        body: { action: 'update-anomaly-status', anomaly_key: 'free text', status: 'resolved' },
      })
      expect(bad.statusCode).toBe(400)
      expect(bad.body.code).toBe('invalid_body')
    })
  })

  // ── /api/health contract ──────────────────────────────────────────────────
  describe('GET /api/health', () => {
    it('serves the shared HealthResponse: storage and data regions included, no secrets', async () => {
      const r = await call('health', { ip: ip() })
      expect(r.statusCode).toBe(200)
      expect(r.body).toMatchObject({
        ok: true,
        db: { ok: true },
        integrations: {
          storage: { configured: true, provider: expect.stringMatching(/^(supabase|database)$/) },
          cnRegion: { configured: expect.any(Boolean) },
        },
        dataRegions: { primary: expect.any(String), configured: expect.any(Array) },
      })
      expect(JSON.stringify(r.body)).not.toMatch(/postgres(ql)?:\/\//)
    })
  })

  // ── Public registry entries: request locale ────────────────────────────────
  describe('POST /api/auth/login never reveals which addresses have an account', () => {
    const login = async (email: string, password: string) =>
      invoke((await import('../../../api/auth/login')).default, { method: 'POST', ip: ip(), body: { email, password } })

    it('unknown, deactivated and SSO-only addresses with a wrong password all answer 401 invalid_credentials', async () => {
      await q(`DELETE FROM rate_limit_buckets WHERE key LIKE 'login:%'`)
      await q(
        `INSERT INTO users (org_id, email, name, password_hash) VALUES ($1, 'sso-only@aeiforo.com', 'SSO only', '') ON CONFLICT (email) DO NOTHING`,
        [DEMO_ORG],
      )
      await q(`UPDATE users SET is_active = false WHERE id = $1`, [U.maya.sub])
      try {
        for (const email of ['nobody-here@aeiforo.com', U.maya.email, 'sso-only@aeiforo.com']) {
          const r = await login(email, 'wrong-password')
          expect(r.statusCode, email).toBe(401)
          expect(r.body.code, email).toBe('invalid_credentials')
        }
        // Only the right password learns that the account is deactivated.
        const right = await login(U.maya.email, 'demo2026')
        expect(right.statusCode).toBe(403)
        expect(right.body.code).toBe('account_deactivated')
      } finally {
        await q(`UPDATE users SET is_active = true WHERE id = $1`, [U.maya.sub])
        await q(`DELETE FROM users WHERE email = 'sso-only@aeiforo.com'`)
        await q(`DELETE FROM rate_limit_buckets WHERE key LIKE 'login:%'`)
      }
    })
  })

  describe('invitation e-mail is rate-limited per organisation', () => {
    it('a sixth batch from one person within 10 minutes is refused with 429', async () => {
      const { default: invitations } = await import('../../../api/invitations')
      const role = (
        await q(`SELECT id FROM roles WHERE org_id = $1 AND slug <> 'platform_admin' ORDER BY slug LIMIT 1`, [DEMO_ORG])
      )[0]?.id as string
      await q(`DELETE FROM rate_limit_buckets WHERE key LIKE 'invitations:%'`)
      const statuses: number[] = []
      for (let i = 0; i < 6; i++) {
        const r = await invoke(invitations, {
          method: 'POST',
          bearer: tokens.admin,
          ip: ip(),
          body: { invitations: [{ email: `rl-${i}-${Date.now()}@invite.test`, name: `RL ${i}`, roleId: role }] },
        })
        statuses.push(r.statusCode)
      }
      expect(statuses).toEqual([201, 201, 201, 201, 201, 429])
      await q(`DELETE FROM rate_limit_buckets WHERE key LIKE 'invitations:%'`)
    })
  })

  describe('public entries answer in the request language', () => {
    it('Accept-Language zh → Chinese error from a public view; en → English', async () => {
      const zh = await call('reports', {
        ip: ip(),
        lang: 'zh-CN,zh;q=0.9',
        query: { view: 'verify', token: 'no-such-token-0000000000' },
      })
      expect(zh.statusCode).toBe(404)
      expect(zh.body.error).toMatch(/[\u4e00-\u9fff]/)
      const en = await call('reports', {
        ip: ip(),
        lang: 'en-GB',
        query: { view: 'verify', token: 'no-such-token-0000000000' },
      })
      expect(en.statusCode).toBe(404)
      expect(en.body.error).not.toMatch(/[\u4e00-\u9fff]/)
    })

    it('a public org action (assurance upload) reports a bad link in the request language', async () => {
      const body = {
        action: 'submit-assurance-statement',
        upload_token: 'unknown-upload-token-000000',
        signed_by: 'x',
        opinion_type: 'limited',
      }
      const zh = await call('org', { method: 'POST', ip: ip(), lang: 'zh-CN', body })
      expect(zh.statusCode).toBe(404)
      expect(zh.body.code).toBe('assurance_token_invalid')
      expect(zh.body.error).toMatch(/[\u4e00-\u9fff]/)
    })
  })
})

describe('SSO cookie parsing (no database)', () => {
  it('reads only a well-formed binding value', async () => {
    const { bindingFromCookieHeader } = await import('../../../server/auth/ssoExchange')
    const v = 'A'.repeat(43)
    expect(bindingFromCookieHeader(`a=1; nexus_sso_binding=${v}; b=2`)).toBe(v)
    expect(bindingFromCookieHeader('nexus_sso_binding=short')).toBeNull()
    expect(bindingFromCookieHeader(undefined)).toBeNull()
    expect(bindingFromCookieHeader(['x=1', `nexus_sso_binding=${v}`])).toBe(v)
  })
})
