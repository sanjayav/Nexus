/**
 * Tenancy & onboarding — real handlers against a throwaway Postgres.
 *
 *   NEXUS_TEST_PG_URL=postgresql://<you>@localhost:5432/<any db> npm test
 *
 * Creates nexus_it_<random> next to that database, applies db/migrations and
 * the reference seed (no demo seed: every tenant here is provisioned through
 * the platform console, like production), runs the flow, drops the database.
 *
 * Covers: operator provisioning, operator isolation from tenant data,
 * tenant-consented support access, invitation accept / expiry / revoke /
 * resend, entity scope, the setup-checklist gates and kickoff, suspension.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { pgDescribe } from './pgHarness'
import type { VercelRequest, VercelResponse } from '@vercel/node'
import { usccCheckChar } from '../../../shared/org/identifiers'

const ADMIN_URL = process.env.NEXUS_TEST_PG_URL
const run = pgDescribe

const PLATFORM_ORG = '00000000-0000-0000-0000-0000000a0000'
const OPERATOR = { sub: '00000000-0000-0000-0000-0000000a0900', email: 'it.ops@nexus.test' }
const USCC = (() => {
  const b = '91310115MA1K4PTXW'
  return b + usccCheckChar(b)
})()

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
  'platform/tenants': () => import('../../../api/platform/tenants'),
  'support-access': () => import('../../../api/support-access'),
  invitations: () => import('../../../api/invitations'),
  'setup-checklist': () => import('../../../api/setup-checklist'),
  'auth/register': () => import('../../../api/auth/register'),
  'auth/login': () => import('../../../api/auth/login'),
  'auth/me': () => import('../../../api/auth/me'),
  org: () => import('../../../api/org'),
}

let ipSeq = 1
async function call(
  route: string,
  init: { method?: string; as?: string; bearer?: string; query?: Record<string, string>; body?: unknown } = {},
): Promise<Res> {
  const mod = await ROUTES[route]()
  const headers: Record<string, string> = {}
  const bearer = init.bearer ?? (init.as ? tokens[init.as] : undefined)
  if (bearer) headers.authorization = `Bearer ${bearer}`
  // A fresh client address per call keeps the public endpoints' IP rate limits out of the way.
  const req = {
    method: init.method ?? 'GET',
    query: init.query ?? {},
    body: init.body,
    headers,
    socket: { remoteAddress: `10.0.${(ipSeq >> 8) & 255}.${ipSeq++ & 255}` },
  }
  const res = mkRes()
  await mod.default(req as unknown as VercelRequest, res)
  return res
}
const one = async (text: string, params: unknown[] = []) => (await q(text, params))[0]
const tokenOf = (url: string) => new URL(url).searchParams.get('token')!

run('tenancy & onboarding (real Postgres)', () => {
  let tenantId = ''
  let adminInviteUrl = ''
  let groupId = ''
  let subId = ''
  let plantId = ''
  let contributorUrl = ''
  let contributorRole = ''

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
    process.env.JWT_SECRET = 'tenancy-test-secret-'.padEnd(64, 'x')
    process.env.MFA_ENC_KEY = 'tenancy-test-mfa-key-'.padEnd(64, 'y')
    delete process.env.RESEND_API_KEY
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

  describe('provisioning (platform console)', () => {
    const body = {
      name: 'Huaneng New Materials',
      nameZh: '华能新材料',
      legalNameZh: '华能新材料股份有限公司',
      uscc: USCC,
      market: 'cn',
      region: 'us',
      plan: 'enterprise',
      seatLimit: 25,
      frameworks: ['cn-sse', 'hkex-esg', 'cn-csds'],
      admin: { name: '周振华', email: 'admin@hn-materials.test', locale: 'zh' },
    }

    it('refuses a region whose database is not configured, and a bad credit code', async () => {
      const eu = await call('platform/tenants', { method: 'POST', as: 'op', body: { ...body, region: 'eu' } })
      expect(eu.statusCode).toBe(400)
      expect(eu.body).toMatchObject({ code: 'region_unavailable' })
      const bad = await call('platform/tenants', {
        method: 'POST',
        as: 'op',
        body: { ...body, uscc: USCC.slice(0, 17) + (USCC[17] === '0' ? '1' : '0') },
      })
      expect(bad.statusCode).toBe(422)
      expect(bad.body).toMatchObject({ code: 'invalid_fields', fields: { uscc: 'check' } })
    })

    it('creates the org, its roles, the group entity and a hashed first-admin invite in one go — audited', async () => {
      const r = await call('platform/tenants', { method: 'POST', as: 'op', body })
      expect(r.statusCode).toBe(201)
      tenantId = r.body.tenant.id
      adminInviteUrl = r.body.invitation.inviteUrl
      expect(r.body.tenant).toMatchObject({
        market: 'cn',
        plan: 'enterprise',
        status: 'active',
        seatLimit: 25,
        uscc: USCC,
      })
      expect(r.body.invitation.delivered).toBe(false)
      expect(adminInviteUrl).toMatch(/\/register\?token=[a-f0-9]{64}$/)
      expect(
        await one(`SELECT count(*)::int AS n FROM roles WHERE org_id = $1 AND is_system`, [tenantId]),
      ).toMatchObject({ n: 11 })
      const root = await one(`SELECT id, type, name FROM org_entities WHERE org_id = $1 AND parent_id IS NULL`, [
        tenantId,
      ])
      expect(root).toMatchObject({ type: 'group', name: '华能新材料股份有限公司' })
      groupId = String(root.id)
      const inv = await one(`SELECT token, token_hash, kind, status, entity_id FROM invitations WHERE org_id = $1`, [
        tenantId,
      ])
      expect(inv).toMatchObject({ token: null, kind: 'first_admin', status: 'pending', entity_id: groupId })
      expect(String(inv.token_hash)).toHaveLength(64)
      expect(await one(`SELECT market, ai_enabled FROM org_settings WHERE org_id = $1`, [tenantId])).toMatchObject({
        market: 'cn',
        ai_enabled: false,
      })
      expect(
        await one(
          `SELECT count(*)::int AS n FROM platform_audit_log WHERE target_org_id = $1 AND action = 'tenant.provision'`,
          [tenantId],
        ),
      ).toMatchObject({ n: 1 })
      expect(
        await one(`SELECT count(*)::int AS n FROM audit_log WHERE org_id = $1 AND action = 'tenant.provisioned'`, [
          tenantId,
        ]),
      ).toMatchObject({ n: 1 })
    })

    it('the console lists the tenant with setup progress and health', async () => {
      const r = await call('platform/tenants', { as: 'op' })
      expect(r.statusCode).toBe(200)
      const t = (r.body as Array<{ id: string; setup: { completed: number }; health: string[] }>).find(
        (x) => x.id === tenantId,
      )!
      expect(t.setup.completed).toBe(0)
      expect(t.health).toContain('no_active_admin')
      expect((r.body as Array<{ id: string }>).some((x) => x.id === PLATFORM_ORG)).toBe(false)
    })
  })

  describe('invitation accept', () => {
    it('lookup is public and says what the invitation is for', async () => {
      const r = await call('auth/register', { query: { token: tokenOf(adminInviteUrl) } })
      expect(r.statusCode).toBe(200)
      expect(r.body).toMatchObject({
        status: 'pending',
        email: 'admin@hn-materials.test',
        orgNameZh: '华能新材料',
        market: 'cn',
        roleSlug: 'platform_admin',
      })
      expect((await call('auth/register', { query: { token: 'f'.repeat(64) } })).statusCode).toBe(404)
    })

    it('register needs an invitation token, and consent is required', async () => {
      const open = await call('auth/register', {
        method: 'POST',
        body: { email: 'x@y.test', name: 'X', password: 'password-1', workspaceName: 'Mine' },
      })
      expect(open.statusCode).toBe(400)
      expect(open.body).toMatchObject({ code: 'invitation_required' })
      const noConsent = await call('auth/register', {
        method: 'POST',
        body: { token: tokenOf(adminInviteUrl), name: '周振华', password: 'password-1' },
      })
      expect(noConsent.statusCode).toBe(422)
    })

    it('accepting creates user + role + membership and returns a session; a second accept fails', async () => {
      const r = await call('auth/register', {
        method: 'POST',
        body: { token: tokenOf(adminInviteUrl), name: '周振华', password: 'password-1', consent: true },
      })
      expect(r.statusCode).toBe(201)
      expect(r.body.user).toMatchObject({
        primaryRole: 'platform_admin',
        orgId: tenantId,
        isPlatformOperator: false,
        locale: 'zh',
      })
      expect(r.body.user.scope).toMatchObject({ orgWide: true })
      tokens.admin = r.body.token
      const m = await one(
        `SELECT role, entity_id FROM org_members WHERE org_id = $1 AND email = 'admin@hn-materials.test'`,
        [tenantId],
      )
      expect(m).toMatchObject({ role: 'platform_admin', entity_id: groupId })
      const again = await call('auth/register', {
        method: 'POST',
        body: { token: tokenOf(adminInviteUrl), name: 'x', password: 'password-1', consent: true },
      })
      expect(again.statusCode).toBe(410)
      expect(
        await one(
          `SELECT accepted_user_id IS NOT NULL AS linked, status FROM invitations WHERE org_id = $1 AND kind = 'first_admin'`,
          [tenantId],
        ),
      ).toMatchObject({ linked: true, status: 'accepted' })
    })
  })

  describe('operator isolation', () => {
    it('an operator session reads no tenant data', async () => {
      for (const view of ['assignments', 'entities', 'members', 'periods', 'published-reports']) {
        const r = await call('org', { as: 'op', query: { view } })
        expect(r.statusCode, view).toBe(403)
      }
      expect((await call('setup-checklist', { as: 'op' })).statusCode).toBe(403)
      expect((await call('invitations', { as: 'op' })).statusCode).toBe(403)
      const support = await call('platform/tenants', { as: 'op', query: { id: tenantId, view: 'support' } })
      expect(support.statusCode).toBe(403)
      expect(support.body).toMatchObject({ code: 'support_access_required' })
    })

    it('a tenant admin cannot use the console', async () => {
      expect((await call('platform/tenants', { as: 'admin' })).statusCode).toBe(403)
      expect((await call('platform/tenants', { method: 'POST', as: 'admin', body: {} })).statusCode).toBe(403)
    })

    it("support access needs the tenant admin's approval, is time-boxed and audited on both sides", async () => {
      const reqd = await call('platform/tenants', {
        method: 'POST',
        as: 'op',
        query: { id: tenantId, action: 'request-support' },
        body: { reason: 'Help configuring frameworks', minutes: 60 },
      })
      expect(reqd.statusCode).toBe(201)
      expect((await call('platform/tenants', { as: 'op', query: { id: tenantId, view: 'support' } })).statusCode).toBe(
        403,
      )
      const list = await call('support-access', { as: 'admin' })
      expect(list.body[0]).toMatchObject({ status: 'pending', operator_email: OPERATOR.email, duration_minutes: 60 })
      const ok = await call('support-access', {
        method: 'POST',
        as: 'admin',
        query: { action: 'approve', id: reqd.body.id },
      })
      expect(ok.statusCode).toBe(200)
      const snap = await call('platform/tenants', { as: 'op', query: { id: tenantId, view: 'support' } })
      expect(snap.statusCode).toBe(200)
      expect(snap.body.entities.length).toBeGreaterThan(0)
      expect(JSON.stringify(snap.body)).not.toMatch(/narrative_body|"value"|evidence/)
      expect(
        await one(`SELECT count(*)::int AS n FROM audit_log WHERE org_id = $1 AND action = 'support.read'`, [tenantId]),
      ).toMatchObject({ n: 1 })
      expect(
        (await call('support-access', { method: 'POST', as: 'admin', query: { action: 'revoke', id: reqd.body.id } }))
          .statusCode,
      ).toBe(200)
      expect((await call('platform/tenants', { as: 'op', query: { id: tenantId, view: 'support' } })).statusCode).toBe(
        403,
      )
    })
  })

  describe('setup checklist', () => {
    it('kickoff is refused while steps are open', async () => {
      const s = await call('setup-checklist', { as: 'admin' })
      expect(s.statusCode).toBe(200)
      expect(s.body.market).toBe('cn')
      expect(s.body.availableFrameworks).toEqual(['cn-sse', 'hkex-esg', 'cn-csds'])
      expect(
        (s.body.steps as Array<{ key: string; missing: string[] }>).find((x) => x.key === 'profile')!.missing,
      ).toEqual(['consolidation_method'])
      const k = await call('setup-checklist', { method: 'POST', as: 'admin', body: { action: 'kickoff' } })
      expect(k.statusCode).toBe(409)
      expect(k.body.code).toBe('gates')
      expect((k.body.missing as Array<{ key: string }>).map((m) => m.key)).toEqual([
        'profile',
        'entities',
        'period',
        'roles',
        'invite',
        'assign',
      ])
    })

    it('profile validates the credit code check digit and stock codes', async () => {
      const base = {
        action: 'profile',
        name: 'Huaneng New Materials',
        nameZh: '华能新材料',
        legalName: 'Huaneng New Materials Co., Ltd.',
        legalNameZh: '华能新材料股份有限公司',
        consolidationMethod: 'operational_control',
        listingVenue: 'sse_main',
      }
      const bad = await call('setup-checklist', {
        method: 'POST',
        as: 'admin',
        body: { ...base, uscc: USCC.slice(0, 17) + 'Z', stockCodeA: '12345' },
      })
      expect(bad.statusCode).toBe(422)
      expect(bad.body.fields).toMatchObject({ uscc: 'charset', stockCodeA: 'format' })
      const ok = await call('setup-checklist', {
        method: 'POST',
        as: 'admin',
        body: { ...base, uscc: USCC.toLowerCase(), stockCodeA: '600888', stockCodeH: '2888' },
      })
      expect(ok.statusCode).toBe(200)
      expect(ok.body.profile).toMatchObject({
        uscc: USCC,
        stockCodeA: '600888',
        consolidationMethod: 'operational_control',
      })
      expect(ok.body.steps[0]).toMatchObject({ key: 'profile', done: true })
    })

    it('the entity tree follows 集团 → 二级单位 → 基地', async () => {
      const top = await call('org', {
        method: 'POST',
        as: 'admin',
        body: { action: 'add-entity', type: 'plant', name: '游离基地' },
      })
      expect(top.statusCode).toBe(422)
      const sub = await call('org', {
        method: 'POST',
        as: 'admin',
        body: {
          action: 'add-entity',
          type: 'subsidiary',
          parent_id: groupId,
          name: '华能光伏',
          equity: 100,
          included_from: '2026-01-01',
        },
      })
      expect(sub.statusCode).toBe(201)
      subId = sub.body.id
      const plant = await call('org', {
        method: 'POST',
        as: 'admin',
        body: { action: 'add-entity', type: 'plant', parent_id: subId, name: '盐城基地' },
      })
      expect(plant.statusCode).toBe(201)
      plantId = plant.body.id
      const wrong = await call('org', {
        method: 'POST',
        as: 'admin',
        body: { action: 'add-entity', type: 'subsidiary', parent_id: plantId, name: 'x' },
      })
      expect(wrong.statusCode).toBe(422)
      const s = await call('setup-checklist', { as: 'admin' })
      expect(s.body.steps[1]).toMatchObject({ key: 'entities', done: true })
    })

    it('period + frameworks stays inside the licence', async () => {
      const period = {
        action: 'period',
        year: 2026,
        startDate: '2026-01-01',
        endDate: '2026-12-31',
        submissionDeadline: '2027-02-28',
      }
      const unlicensed = await call('setup-checklist', {
        method: 'POST',
        as: 'admin',
        body: { ...period, frameworks: ['gri'] },
      })
      expect(unlicensed.statusCode).toBe(403)
      const ok = await call('setup-checklist', {
        method: 'POST',
        as: 'admin',
        body: { ...period, frameworks: ['cn-sse', 'hkex-esg'] },
      })
      expect(ok.statusCode).toBe(200)
      expect(ok.body.year).toBe(2026)
      expect(ok.body.periods).toHaveLength(2)
      expect(ok.body.steps[2]).toMatchObject({ key: 'period', done: true })
      const enable = await call('org', {
        method: 'POST',
        as: 'admin',
        body: { action: 'enable-framework', framework_id: 'gri' },
      })
      expect(enable.statusCode).toBe(403)
    })

    it('roles are confirmed explicitly', async () => {
      const r = await call('setup-checklist', { method: 'POST', as: 'admin', body: { action: 'confirm-roles' } })
      expect(r.body.steps[3]).toMatchObject({ key: 'roles', done: true })
    })

    it('invitations carry a grantable role and an entity scope', async () => {
      const roles = await q(`SELECT id, slug FROM roles WHERE org_id = $1`, [tenantId])
      contributorRole = String(roles.find((r) => r.slug === 'data_contributor')!.id)
      const noScope = await call('invitations', {
        method: 'POST',
        as: 'admin',
        body: { invitations: [{ email: 'liu@hn-materials.test', name: '刘洋', roleId: contributorRole }] },
      })
      expect(noScope.statusCode).toBe(422)
      expect(noScope.body.errors[0]).toMatchObject({ code: 'scope_required' })
      const foreign = await call('invitations', {
        method: 'POST',
        as: 'admin',
        body: {
          invitations: [
            {
              email: 'liu@hn-materials.test',
              name: '刘洋',
              roleId: contributorRole,
              entityId: '00000000-0000-0000-0000-00000000dead',
            },
          ],
        },
      })
      expect(foreign.statusCode).toBe(422)
      const ok = await call('invitations', {
        method: 'POST',
        as: 'admin',
        body: {
          invitations: [
            { email: 'liu@hn-materials.test', name: '刘洋', roleId: contributorRole, entityId: plantId, locale: 'zh' },
            {
              email: 'li@hn-materials.test',
              name: '李明',
              roleId: String(roles.find((r) => r.slug === 'subsidiary_lead')!.id),
              entityId: subId,
            },
          ],
        },
      })
      expect(ok.statusCode).toBe(201)
      expect(ok.body.emailConfigured).toBe(false)
      contributorUrl = ok.body.invitations[0].inviteUrl
      const dup = await call('invitations', {
        method: 'POST',
        as: 'admin',
        body: {
          invitations: [{ email: 'liu@hn-materials.test', name: '刘洋', roleId: contributorRole, entityId: plantId }],
        },
      })
      expect(dup.statusCode).toBe(422)
      expect(dup.body.errors[0]).toMatchObject({ code: 'already_invited' })
      const list = await call('invitations', { as: 'admin' })
      expect((list.body as Array<{ email: string }>).find((i) => i.email === 'liu@hn-materials.test')).toMatchObject({
        status: 'pending',
        entityName: '盐城基地',
        roleSlug: 'data_contributor',
      })
    })

    it('kickoff needs every assignment to have an assignee and a due date, then opens the periods', async () => {
      const assign = await call('org', {
        method: 'POST',
        as: 'admin',
        body: {
          action: 'bulk-add-assignments',
          framework_id: 'cn-sse',
          entity_id: plantId,
          filter: { gri_codes: ['CNSSE-ABC-1'] },
          assignee_email: 'liu@hn-materials.test',
          assignee_name: '刘洋',
        },
      })
      expect(assign.statusCode).toBe(200)
      expect(assign.body.totalCreated).toBeGreaterThan(0)
      let s = await call('setup-checklist', { as: 'admin' })
      expect(s.body.steps[5]).toMatchObject({ key: 'assign', done: false, missing: ['incomplete'] })
      await q(`UPDATE question_assignments SET due_date = '2027-02-28' WHERE org_id = $1`, [tenantId])
      // A second person at another unit, so scope can be checked after acceptance.
      await call('org', {
        method: 'POST',
        as: 'admin',
        body: {
          action: 'bulk-add-assignments',
          framework_id: 'cn-sse',
          entity_id: subId,
          filter: { gri_codes: ['CNSSE-AUC-1'] },
          assignee_email: 'li@hn-materials.test',
          assignee_name: '李明',
          due_date: '2027-02-28',
        },
      })
      s = await call('setup-checklist', { as: 'admin' })
      expect(s.body.readyForKickoff).toBe(true)
      const k = await call('setup-checklist', { method: 'POST', as: 'admin', body: { action: 'kickoff' } })
      expect(k.statusCode).toBe(200)
      expect(k.body.kickoffAt).toBeTruthy()
      expect(k.body.notified).toBe(2)
      expect(
        await one(`SELECT count(*)::int AS n FROM reporting_periods WHERE org_id = $1 AND status = 'active'`, [
          tenantId,
        ]),
      ).toMatchObject({ n: 2 })
      expect(
        await one(`SELECT count(*)::int AS n FROM question_assignments WHERE org_id = $1 AND period_id IS NULL`, [
          tenantId,
        ]),
      ).toMatchObject({ n: 0 })
      expect(
        (await call('setup-checklist', { method: 'POST', as: 'admin', body: { action: 'kickoff' } })).statusCode,
      ).toBe(409)
    })
  })

  describe('invitation lifecycle and scope', () => {
    it('an expired invitation cannot be accepted until it is re-sent, and the old link dies', async () => {
      await q(
        `UPDATE invitations SET expires_at = now() - interval '1 minute' WHERE org_id = $1 AND email = 'liu@hn-materials.test'`,
        [tenantId],
      )
      const lookup = await call('auth/register', { query: { token: tokenOf(contributorUrl) } })
      expect(lookup.body.status).toBe('expired')
      const late = await call('auth/register', {
        method: 'POST',
        body: { token: tokenOf(contributorUrl), name: '刘洋', password: 'password-2', consent: true },
      })
      expect(late.statusCode).toBe(410)
      const inv = await one(`SELECT id FROM invitations WHERE org_id = $1 AND email = 'liu@hn-materials.test'`, [
        tenantId,
      ])
      const resent = await call('invitations', {
        method: 'POST',
        as: 'admin',
        query: { action: 'resend', id: String(inv.id) },
      })
      expect(resent.statusCode).toBe(200)
      expect(resent.body.invitation).toMatchObject({ status: 'pending', sendCount: 2 })
      expect((await call('auth/register', { query: { token: tokenOf(contributorUrl) } })).statusCode).toBe(404)
      contributorUrl = resent.body.inviteUrl
    })

    it('a revoked invitation cannot be accepted', async () => {
      const roles = await q(`SELECT id FROM roles WHERE org_id = $1 AND slug = 'viewer'`, [tenantId])
      const made = await call('invitations', {
        method: 'POST',
        as: 'admin',
        body: { invitations: [{ email: 'gone@hn-materials.test', name: 'Gone', roleId: String(roles[0].id) }] },
      })
      expect(made.statusCode).toBe(201)
      const id = made.body.invitations[0].id
      expect(
        (await call('invitations', { method: 'POST', as: 'admin', query: { action: 'revoke', id } })).body.invitation
          .status,
      ).toBe('revoked')
      const r = await call('auth/register', {
        method: 'POST',
        body: {
          token: tokenOf(made.body.invitations[0].inviteUrl),
          name: 'Gone',
          password: 'password-3',
          consent: true,
        },
      })
      expect(r.statusCode).toBe(410)
      expect(r.body.code).toBe('revoked')
      expect(
        (await call('invitations', { method: 'POST', as: 'admin', query: { action: 'resend', id } })).statusCode,
      ).toBe(409)
    })

    it('the contributor joins scoped to their site and sees only their own items', async () => {
      const r = await call('auth/register', {
        method: 'POST',
        body: { token: tokenOf(contributorUrl), name: '刘洋', password: 'password-2', consent: true },
      })
      expect(r.statusCode).toBe(201)
      tokens.contrib = r.body.token
      expect(r.body.user).toMatchObject({ primaryRole: 'data_contributor' })
      expect(r.body.user.scope).toEqual({
        orgWide: false,
        entities: [{ id: plantId, name: '盐城基地', type: 'plant' }],
      })
      const mine = await call('org', { as: 'contrib', query: { view: 'my-assignments' } })
      expect(mine.statusCode).toBe(200)
      expect(mine.body.length).toBeGreaterThan(0)
      expect(
        (mine.body as Array<{ entity_id: string; assignee_email: string }>).every(
          (a) => a.entity_id === plantId && a.assignee_email === 'liu@hn-materials.test',
        ),
      ).toBe(true)
      expect(
        await one(
          `SELECT count(*)::int AS n FROM question_assignments WHERE org_id = $1 AND assignee_email = 'liu@hn-materials.test' AND assignee_user_id IS NULL`,
          [tenantId],
        ),
      ).toMatchObject({ n: 0 })
      // The contributor cannot invite or administer.
      expect((await call('invitations', { as: 'contrib' })).statusCode).toBe(403)
      expect((await call('setup-checklist', { as: 'contrib' })).statusCode).toBe(403)
    })
  })

  describe('suspension', () => {
    it('suspending a tenant locks out every member; reactivating restores access', async () => {
      const noReason = await call('platform/tenants', {
        method: 'POST',
        as: 'op',
        query: { id: tenantId, action: 'suspend' },
        body: {},
      })
      expect(noReason.statusCode).toBe(400)
      const s = await call('platform/tenants', {
        method: 'POST',
        as: 'op',
        query: { id: tenantId, action: 'suspend' },
        body: { reason: 'Contract lapsed' },
      })
      expect(s.statusCode).toBe(200)
      expect(s.body.status).toBe('suspended')
      expect((await call('auth/me', { as: 'admin' })).statusCode).toBe(401)
      expect((await call('auth/me', { as: 'contrib' })).statusCode).toBe(401)
      const login = await call('auth/login', {
        method: 'POST',
        body: { email: 'admin@hn-materials.test', password: 'password-1' },
      })
      expect(login.statusCode).toBe(403)
      expect(login.body.code).toBe('tenant_suspended')
      const back = await call('platform/tenants', {
        method: 'POST',
        as: 'op',
        query: { id: tenantId, action: 'reactivate' },
      })
      expect(back.body.status).toBe('active')
      expect((await call('auth/me', { as: 'admin' })).statusCode).toBe(200)
      const actions = (
        await q(`SELECT action FROM platform_audit_log WHERE target_org_id = $1 ORDER BY created_at`, [tenantId])
      ).map((r) => r.action)
      expect(actions).toEqual(
        expect.arrayContaining([
          'tenant.provision',
          'support.request',
          'support.read',
          'tenant.suspend',
          'tenant.reactivate',
        ]),
      )
    })
  })
})
