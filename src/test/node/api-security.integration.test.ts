/**
 * API security — real handlers against a real (throwaway) Postgres.
 *
 *   NEXUS_TEST_PG_URL=postgresql://<you>@localhost:5432/postgres npm test
 *
 * Creates nexus_it_<random>, applies db/migrations, the reference seed and the
 * demo seed (both demo orgs), runs the checks, drops the database. Skipped when
 * NEXUS_TEST_PG_URL is unset (CI sets it with a postgres service).
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { pgDescribe, demoAsOrdinaryTenant } from './pgHarness'
import * as OTPAuth from 'otpauth'
import type { VercelRequest, VercelResponse } from '@vercel/node'

const ADMIN_URL = process.env.NEXUS_TEST_PG_URL
const run = pgDescribe

const DEMO_ORG = '00000000-0000-0000-0000-000000000001'
const CN_ORG = '00000000-0000-0000-0000-0000000c0001'
const U = {
  admin: { sub: '00000000-0000-0000-0000-000000000100', email: 'admin@aeiforo.com' },
  tl: { sub: '00000000-0000-0000-0000-000000000101', email: 'tl@aeiforo.com' },
  fm: { sub: '00000000-0000-0000-0000-000000000102', email: 'fm@aeiforo.com' },
  so: { sub: '00000000-0000-0000-0000-000000000103', email: 'so@aeiforo.com' },
  maya: { sub: '00000000-0000-0000-0000-000000000201', email: 'maya@aeiforo.com' },
  aud: { sub: '00000000-0000-0000-0000-000000000202', email: 'aud@aeiforo.com' },
  zhou: { sub: '00000000-0000-0000-0000-0000000c0100', email: 'zhou.zhenhua@aeiforo-cn.example' },
}
// Seeded demo ids are not RFC-4122 v4, which the API's zod schemas reject
// (400) before any ownership check — create real ones in beforeAll.
let CN_GROUP_ENTITY = ''
let DEMO_GROUP_ENTITY = ''
let CN_USER = ''

type Q = (text: string, params?: unknown[]) => Promise<Array<Record<string, unknown>>>
let q: Q
let dbName = ''
let closeAll: () => Promise<void> = async () => {}
const tokens: Record<string, string> = {}

interface Res {
  statusCode: number
  body: unknown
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
  org: () => import('../../../api/org'),
  'auth/me': () => import('../../../api/auth/me'),
  'auth/login': () => import('../../../api/auth/login'),
  'auth/register': () => import('../../../api/auth/register'),
  'auth/mfa/verify': () => import('../../../api/auth/mfa/verify'),
  'auth/mfa/disable': () => import('../../../api/auth/mfa/disable'),
  'auth/mfa/status': () => import('../../../api/auth/mfa/status'),
  users: () => import('../../../api/users/index'),
  'users/index': () => import('../../../api/users/index'),
  'roles/index': () => import('../../../api/roles/index'),
  'roles/[id]': () => import('../../../api/roles/[id]'),
  'emission-factors': () => import('../../../api/emission-factors'),
  'workflow/index': () => import('../../../api/workflow/index'),
  'reports/[id]/ixbrl': () => import('../../../api/reports/[id]/ixbrl'),
  'reports/index': () => import('../../../api/reports/index'),
}

async function call(
  route: string,
  init: {
    method?: string
    as?: string
    bearer?: string
    query?: Record<string, string>
    body?: unknown
    headers?: Record<string, string>
  } = {},
): Promise<Res> {
  const load = ROUTES[route]
  if (!load) throw new Error(`no route loader for ${route}`)
  const mod = await load()
  const headers: Record<string, string> = { ...(init.headers ?? {}) }
  const bearer = init.bearer ?? (init.as ? tokens[init.as] : undefined)
  if (bearer) headers.authorization = `Bearer ${bearer}`
  const req = {
    method: init.method ?? 'GET',
    query: init.query ?? {},
    body: init.body,
    headers,
    socket: { remoteAddress: '127.0.0.1' },
  }
  const res = mkRes()
  await mod.default(req as unknown as VercelRequest, res)
  return res
}
const org = (as: string, body: Record<string, unknown>) => call('org', { method: 'POST', as, body })
const one = async (text: string, params: unknown[] = []) => (await q(text, params))[0]

run('API security (real Postgres)', () => {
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
    process.env.JWT_SECRET = 'integration-test-secret-'.padEnd(64, 'x')
    process.env.MFA_ENC_KEY = 'integration-test-mfa-key-'.padEnd(64, 'y')
    delete process.env.NEXUS_TRUSTED_PROXY
    delete process.env.VERCEL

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
    for (const [k, v] of Object.entries(U)) {
      tokens[k] = await signToken({
        sub: v.sub,
        org: k === 'zhou' ? CN_ORG : DEMO_ORG,
        email: v.email,
        org_region: 'us',
      })
    }
    // A subsidiary sits under the group (集团 → 二级单位 → 基地, enforced by add-entity).
    const rootOf = async (orgId: string) =>
      String(
        (
          await one(`SELECT id FROM org_entities WHERE org_id = $1 AND parent_id IS NULL ORDER BY created_at LIMIT 1`, [
            orgId,
          ])
        ).id,
      )
    const demoEnt = await org('admin', {
      action: 'add-entity',
      type: 'subsidiary',
      name: 'IT Demo Sub',
      parent_id: await rootOf(DEMO_ORG),
    })
    const cnEnt = await org('zhou', {
      action: 'add-entity',
      type: 'subsidiary',
      name: 'IT 二级单位',
      parent_id: await rootOf(CN_ORG),
    })
    expect(demoEnt.statusCode).toBe(201)
    expect(cnEnt.statusCode).toBe(201)
    DEMO_GROUP_ENTITY = (demoEnt.body as { id: string }).id
    CN_GROUP_ENTITY = (cnEnt.body as { id: string }).id
    const cnUser = await call('users/index', {
      method: 'POST',
      as: 'zhou',
      body: { email: 'cn.it@aeiforo-cn.example', name: '测试', password: 'cn-password-1', mode: 'create' },
    })
    expect(cnUser.statusCode).toBe(201)
    CN_USER = (cnUser.body as { id: string }).id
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

  describe('one role model', () => {
    it('membership role and user role agree for every demo user', async () => {
      const rows = await q(`
        SELECT m.email, m.role AS member_role, r.slug AS user_role
        FROM org_members m JOIN user_roles ur ON ur.user_id = m.user_id JOIN roles r ON r.id = ur.role_id`)
      expect(rows.length).toBeGreaterThan(10)
      for (const r of rows) expect(r.user_role, String(r.email)).toBe(r.member_role)
    })

    it('session payload carries server permissions, primary role and home route', async () => {
      const me = await call('auth/me', { as: 'so' })
      expect(me.statusCode).toBe(200)
      expect(me.body).toMatchObject({
        primaryRole: 'group_sustainability_officer',
        homeRoute: '/',
        isPlatformOperator: false,
      })
      expect((me.body as { permissions: string[] }).permissions).toEqual(
        expect.arrayContaining(['workflow.approve', 'workflow.review']),
      )
      expect((me.body as { permissions: string[] }).permissions).not.toContain('admin.users')
    })

    it('every org has the full system role catalogue', async () => {
      const r = await one(`SELECT count(*)::int AS n FROM roles WHERE org_id = $1 AND is_system`, [CN_ORG])
      expect(r.n).toBe(11)
    })
  })

  describe('MFA', () => {
    const secret = new OTPAuth.Secret({ size: 20 })
    const totp = () =>
      new OTPAuth.TOTP({
        issuer: 'Nexus',
        label: U.tl.email,
        algorithm: 'SHA1',
        digits: 6,
        period: 30,
        secret,
      }).generate()

    beforeAll(async () => {
      const { encrypt } = await import('../../../server/platform/crypto')
      await q(`INSERT INTO user_mfa (user_id, secret_enc, enabled, recovery_codes_enc) VALUES ($1, $2, true, NULL)`, [
        U.tl.sub,
        encrypt(secret.base32),
      ])
    })

    it('the pre-MFA temp token is not a session anywhere', async () => {
      const login = await call('auth/login', { method: 'POST', body: { email: U.tl.email, password: 'demo2026' } })
      expect(login.statusCode).toBe(200)
      const temp = login.body as { tempToken: string; mfaRequired: boolean }
      expect(temp.mfaRequired).toBe(true)
      for (const route of ['auth/me', 'users', 'auth/mfa/status']) {
        expect((await call(route, { bearer: temp.tempToken })).statusCode, route).toBe(401)
      }
      expect((await call('org', { bearer: temp.tempToken, query: { view: 'entities' } })).statusCode).toBe(401)
      expect(
        (
          await call('auth/mfa/disable', {
            method: 'POST',
            bearer: temp.tempToken,
            body: { password: 'demo2026', code: '000000' },
          })
        ).statusCode,
      ).toBe(401)

      const ok = await call('auth/mfa/verify', { method: 'POST', body: { tempToken: temp.tempToken, code: totp() } })
      expect(ok.statusCode).toBe(200)
      expect((ok.body as { user: { primaryRole: string } }).user.primaryRole).toBe('subsidiary_lead')
    })

    it('disabling MFA needs the password AND a valid code', async () => {
      expect(
        (await call('auth/mfa/disable', { method: 'POST', as: 'tl', body: { password: 'demo2026' } })).statusCode,
      ).toBe(400)
      expect(
        (await call('auth/mfa/disable', { method: 'POST', as: 'tl', body: { password: 'demo2026', code: '000000' } }))
          .statusCode,
      ).toBe(401)
      expect((await one(`SELECT enabled FROM user_mfa WHERE user_id = $1`, [U.tl.sub]))?.enabled).toBe(true)
      expect(
        (await call('auth/mfa/disable', { method: 'POST', as: 'tl', body: { password: 'demo2026', code: totp() } }))
          .statusCode,
      ).toBe(200)
      expect(await one(`SELECT 1 FROM user_mfa WHERE user_id = $1`, [U.tl.sub])).toBeUndefined()
    })
  })

  describe('login rate limit', () => {
    it('a spoofed X-Forwarded-For does not buy a fresh bucket', async () => {
      await q(`TRUNCATE rate_limit_buckets`)
      const statuses: number[] = []
      for (let i = 0; i < 11; i++) {
        const r = await call('auth/login', {
          method: 'POST',
          headers: { 'x-forwarded-for': `203.0.113.${i}` },
          body: { email: `nobody${i}@x.test`, password: 'x' },
        })
        statuses.push(r.statusCode)
      }
      expect(statuses.slice(0, 10).every((s) => s === 401)).toBe(true)
      expect(statuses[10]).toBe(429)
      await q(`TRUNCATE rate_limit_buckets`)
    })
  })

  describe('workflow: server state machine + four-eyes', () => {
    let itemId = ''
    let qiId = ''
    beforeAll(async () => {
      const qi = await one(
        `SELECT id, gri_code, line_item FROM questionnaire_item WHERE framework_id = 'gri' AND gri_code = '305-1' LIMIT 1`,
      )
      qiId = String(qi.id)
      const created = await org('admin', {
        action: 'add-assignment',
        framework_id: 'gri',
        question_id: qiId,
        gri_code: qi.gri_code,
        line_item: qi.line_item,
        entity_id: DEMO_GROUP_ENTITY,
        assignee_email: U.admin.email,
        assignee_name: 'Jane',
        assignee_user_id: U.admin.sub,
      })
      expect(created.statusCode).toBe(201)
      itemId = (created.body as { id: string }).id
    })

    it('illegal jumps are refused (not_started → approved)', async () => {
      const r = await org('so', { action: 'update-assignment', id: itemId, patch: { status: 'approved' } })
      expect(r.statusCode).toBe(409)
      expect(r.body).toMatchObject({ code: 'illegal_transition' })
    })

    it('only the assignee may enter values', async () => {
      const r = await org('maya', { action: 'update-assignment', id: itemId, patch: { value: 1 } })
      expect(r.statusCode).toBe(403)
    })

    it('an admin cannot approve figures they prepared and submitted', async () => {
      expect(
        (
          await org('admin', {
            action: 'update-assignment',
            id: itemId,
            expected_version: 1,
            patch: { value: 1234, status: 'submitted' },
          })
        ).statusCode,
      ).toBe(200)
      const self = await org('admin', { action: 'update-assignment', id: itemId, patch: { status: 'approved' } })
      expect(self.statusCode).toBe(403)
      expect(self.body).toMatchObject({ code: 'sod_violation' })
      const row = await one(`SELECT status, submitted_by, prepared_by FROM question_assignments WHERE id = $1`, [
        itemId,
      ])
      expect(row).toMatchObject({ status: 'submitted', submitted_by: U.admin.sub, prepared_by: U.admin.sub })
    })

    it('frozen data cannot change after submission', async () => {
      const r = await org('admin', { action: 'update-assignment', id: itemId, patch: { value: 1 } })
      expect(r.statusCode).toBe(409)
    })

    it('a second person approves; reopening needs a reason', async () => {
      const ok = await org('so', { action: 'update-assignment', id: itemId, patch: { status: 'approved' } })
      expect(ok.statusCode).toBe(200)
      expect(await one(`SELECT approved_by FROM question_assignments WHERE id = $1`, [itemId])).toMatchObject({
        approved_by: U.so.sub,
      })
      expect(
        (await org('so', { action: 'update-assignment', id: itemId, patch: { status: 'in_progress' } })).statusCode,
      ).toBe(422)
      expect(
        (
          await org('so', {
            action: 'update-assignment',
            id: itemId,
            patch: { status: 'in_progress', comment: 'restatement' },
          })
        ).statusCode,
      ).toBe(200)
    })

    it('rejecting needs a note', async () => {
      await org('admin', { action: 'update-assignment', id: itemId, patch: { status: 'submitted' } })
      // (the item sits on a root entity outside tl's subsidiary subtree, so the org-wide officer decides)
      expect(
        (await org('so', { action: 'update-assignment', id: itemId, patch: { status: 'rejected' } })).statusCode,
      ).toBe(422)
      expect(
        (
          await org('so', {
            action: 'update-assignment',
            id: itemId,
            patch: { status: 'rejected', comment: 'wrong unit' },
          })
        ).statusCode,
      ).toBe(200)
    })
  })

  describe('role grants', () => {
    let hrToken = ''
    let roleIds: Record<string, string> = {}
    beforeAll(async () => {
      const rows = await q(`SELECT id, slug FROM roles WHERE org_id = $1`, [DEMO_ORG])
      roleIds = Object.fromEntries(rows.map((r) => [String(r.slug), String(r.id)]))
      const perms = await q(
        `SELECT id FROM permissions WHERE resource || '.' || action IN ('admin.users', 'dashboard.view')`,
      )
      const role = await call('roles/index', {
        method: 'POST',
        as: 'admin',
        body: { name: 'People admin', slug: 'people_admin', permissionIds: perms.map((p) => p.id) },
      })
      expect(role.statusCode).toBe(201)
      const created = await call('users/index', {
        method: 'POST',
        as: 'admin',
        body: {
          email: 'hr@aeiforo.com',
          name: 'HR',
          password: 'hr-password-1',
          roleId: (role.body as { id: string }).id,
          mode: 'create',
        },
      })
      expect(created.statusCode).toBe(201)
      const { signToken } = await import('../../../server/auth/tokens')
      hrToken = await signToken({
        sub: String((created.body as { id: string }).id),
        org: DEMO_ORG,
        email: 'hr@aeiforo.com',
      })
    })

    it('nobody changes their own roles', async () => {
      const r = await call('users/index', {
        method: 'PUT',
        as: 'admin',
        query: { id: U.admin.sub },
        body: { roleIds: [roleIds.viewer] },
      })
      expect(r.statusCode).toBe(403)
      expect(r.body).toMatchObject({ code: 'self_grant' })
    })

    it("another tenant's role id is unknown here", async () => {
      const cnRole = await one(`SELECT id FROM roles WHERE org_id = $1 AND slug = 'platform_admin'`, [CN_ORG])
      const r = await call('users/index', {
        method: 'PUT',
        as: 'admin',
        query: { id: U.maya.sub },
        body: { roleIds: [cnRole.id] },
      })
      expect(r.statusCode).toBe(404)
    })

    it('a low-rank user admin cannot grant above their rank or their permissions', async () => {
      const up = await call('users/index', {
        method: 'PUT',
        bearer: hrToken,
        query: { id: U.maya.sub },
        body: { roleIds: [roleIds.platform_admin] },
      })
      expect(up.statusCode).toBe(403)
      expect(up.body).toMatchObject({ code: 'rank_exceeded' })
      const esc = await call('users/index', {
        method: 'PUT',
        bearer: hrToken,
        query: { id: U.maya.sub },
        body: { roleIds: [roleIds.data_contributor] },
      })
      expect(esc.statusCode).toBe(403)
      const outranked = await call('users/index', {
        method: 'PUT',
        bearer: hrToken,
        query: { id: U.admin.sub },
        body: { isActive: false },
      })
      expect(outranked.statusCode).toBe(403)
      const invite = await call('users/index', {
        method: 'POST',
        bearer: hrToken,
        body: { email: 'x@aeiforo.com', roleId: roleIds.platform_admin, mode: 'invite' },
      })
      expect(invite.statusCode).toBe(403)
    })

    it('system roles are not tenant-editable; custom roles cannot gain permissions the editor lacks', async () => {
      const sys = await call('roles/[id]', {
        method: 'PUT',
        as: 'admin',
        query: { id: roleIds.viewer },
        body: { permissionIds: [] },
      })
      expect(sys.statusCode).toBe(403)
      const reserved = await call('roles/index', { method: 'POST', as: 'admin', body: { name: 'x', slug: 'admin' } })
      expect(reserved.statusCode).toBe(409)
    })

    it("membership role changes go through the same grant rules and update the user's role", async () => {
      const u = await call('users/index', {
        method: 'POST',
        as: 'admin',
        body: {
          email: 'it.member@aeiforo.com',
          name: 'Member',
          password: 'member-pw-1',
          roleId: roleIds.data_contributor,
          mode: 'create',
        },
      })
      expect(u.statusCode).toBe(201)
      const memberId = (u.body as { id: string }).id
      const r = await org('admin', {
        action: 'add-member',
        entity_id: DEMO_GROUP_ENTITY,
        email: 'it.member@aeiforo.com',
        name: 'Member',
        role: 'viewer',
        user_id: memberId,
      })
      expect(r.statusCode).toBe(201)
      const role = await one(
        `SELECT r.slug FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = $1`,
        [memberId],
      )
      expect(role.slug).toBe('viewer')
      const up = await call('org', {
        method: 'POST',
        bearer: hrToken,
        body: {
          action: 'add-member',
          entity_id: DEMO_GROUP_ENTITY,
          email: 'it.member@aeiforo.com',
          name: 'Member',
          role: 'platform_admin',
          user_id: memberId,
        },
      })
      expect(up.statusCode).toBe(403)
      const unknown = await org('admin', {
        action: 'add-member',
        entity_id: DEMO_GROUP_ENTITY,
        email: 'z@aeiforo.com',
        name: 'Z',
        role: 'no_such_role',
      })
      expect(unknown.statusCode).toBe(404)
    })
  })

  describe('deactivated users', () => {
    it('are refused on every route, GETs included, with their still-valid token', async () => {
      expect((await call('org', { as: 'fm', query: { view: 'entities' } })).statusCode).toBe(200)
      expect(
        (await call('users/index', { method: 'PUT', as: 'admin', query: { id: U.fm.sub }, body: { isActive: false } }))
          .statusCode,
      ).toBe(200)
      expect((await call('org', { as: 'fm', query: { view: 'entities' } })).statusCode).toBe(401)
      expect((await call('auth/me', { as: 'fm' })).statusCode).toBe(401)
      expect((await call('users/index', { as: 'fm' })).statusCode).toBe(401)
      expect((await call('emission-factors', { as: 'fm' })).statusCode).toBe(401)
      expect((await call('workflow/index', { as: 'fm', query: { view: 'review-queue' } })).statusCode).toBe(401)
    })
  })

  describe('tenant isolation of foreign ids', () => {
    it("entity / member / assignment / comment writes reject another tenant's ids", async () => {
      expect(
        (await org('admin', { action: 'add-entity', type: 'plant', name: 'X', parent_id: CN_GROUP_ENTITY })).statusCode,
      ).toBe(404)
      expect(
        (await org('admin', { action: 'update-entity', id: DEMO_GROUP_ENTITY, parent_id: CN_GROUP_ENTITY })).statusCode,
      ).toBe(404)
      expect((await org('admin', { action: 'update-entity', id: CN_GROUP_ENTITY, name: 'pwned' })).statusCode).toBe(404)
      expect(
        (
          await org('admin', {
            action: 'add-member',
            entity_id: CN_GROUP_ENTITY,
            email: 'a@example.com',
            name: 'a',
            role: 'viewer',
          })
        ).statusCode,
      ).toBe(404)
      expect(
        (
          await org('admin', {
            action: 'add-member',
            entity_id: DEMO_GROUP_ENTITY,
            email: 'cn.it@aeiforo-cn.example',
            name: 'z',
            role: 'viewer',
            user_id: CN_USER,
          })
        ).statusCode,
      ).toBe(404)
      const qi = await one(`SELECT id, gri_code, line_item FROM questionnaire_item WHERE framework_id = 'gri' LIMIT 1`)
      expect(
        (
          await org('admin', {
            action: 'add-assignment',
            question_id: qi.id,
            gri_code: qi.gri_code,
            line_item: qi.line_item,
            entity_id: CN_GROUP_ENTITY,
            assignee_email: 'a@example.com',
          })
        ).statusCode,
      ).toBe(404)
      expect(
        (
          await org('admin', {
            action: 'add-assignment',
            question_id: qi.id,
            gri_code: qi.gri_code,
            line_item: qi.line_item,
            entity_id: DEMO_GROUP_ENTITY,
            assignee_email: 'cn.it@aeiforo-cn.example',
            assignee_user_id: CN_USER,
          })
        ).statusCode,
      ).toBe(404)
      const cnItem = await one(`SELECT id FROM question_assignments WHERE org_id = $1 LIMIT 1`, [CN_ORG])
      expect((await org('admin', { action: 'add-comment', assignment_id: cnItem.id, body: 'hi' })).statusCode).toBe(404)
      expect(
        await one(`SELECT count(*)::int AS n FROM assignment_comments WHERE assignment_id = $1`, [cnItem.id]),
      ).toMatchObject({ n: 0 })
      expect(
        (await org('admin', { action: 'update-entity', id: DEMO_GROUP_ENTITY, parent_id: DEMO_GROUP_ENTITY }))
          .statusCode,
      ).toBe(409)
    })

    it('GET views require the matching permission', async () => {
      expect(
        (
          await call('org', {
            as: 'maya',
            query: { view: 'assurance-upload-link', id: '00000000-0000-0000-0000-000000000000' },
          })
        ).statusCode,
      ).toBe(403)
      expect((await call('org', { as: 'maya', query: { view: 'entities' } })).statusCode).toBe(200)
    })
  })

  describe('emission factors', () => {
    const factor = {
      scope: 2,
      category: 'purchased_electricity',
      fuel_or_activity: 'Grid electricity',
      region: 'XX',
      unit: 'kgCO2e/kWh',
      co2e_per_unit: 0.5,
      source: 'IT',
      source_version: '1',
      valid_from: '2026-01-01',
    }

    it('tenant admins cannot write the global library', async () => {
      const r = await call('emission-factors', {
        method: 'POST',
        as: 'admin',
        body: { ...factor, scope_owner: 'global' },
      })
      expect(r.statusCode).toBe(403)
      const g = await one(`SELECT id FROM emission_factors WHERE org_id IS NULL LIMIT 1`)
      expect(
        (await call('emission-factors', { method: 'DELETE', as: 'admin', query: { id: String(g.id) } })).statusCode,
      ).toBe(403)
      expect(await one(`SELECT is_active FROM emission_factors WHERE id = $1`, [g.id])).toMatchObject({
        is_active: true,
      })
    })

    it('tenant factors belong to and are visible only to their tenant', async () => {
      const r = await call('emission-factors', { method: 'POST', as: 'admin', body: factor })
      expect(r.statusCode).toBe(201)
      const id = (r.body as { id: string }).id
      expect(await one(`SELECT org_id FROM emission_factors WHERE id = $1`, [id])).toMatchObject({ org_id: DEMO_ORG })
      const cn = await call('emission-factors', { as: 'zhou' })
      expect((cn.body as Array<{ id: string }>).some((f) => f.id === id)).toBe(false)
      const own = await call('emission-factors', { as: 'admin' })
      expect((own.body as Array<{ id: string }>).some((f) => f.id === id)).toBe(true)
      expect((await call('emission-factors', { method: 'DELETE', as: 'zhou', query: { id } })).statusCode).toBe(404)
    })

    it('platform operators (outside tenant roles) can edit the global library', async () => {
      await q(`INSERT INTO platform_operators (user_id, granted_by) VALUES ($1, 'integration-test')`, [U.admin.sub])
      try {
        const r = await call('emission-factors', {
          method: 'POST',
          as: 'admin',
          body: { ...factor, scope_owner: 'global' },
        })
        expect(r.statusCode).toBe(201)
        expect(
          await one(`SELECT org_id FROM emission_factors WHERE id = $1`, [(r.body as { id: string }).id]),
        ).toMatchObject({ org_id: null })
        expect(((await call('auth/me', { as: 'admin' })).body as { permissions: string[] }).permissions).toContain(
          'platform.emission_factors',
        )
      } finally {
        await q(`DELETE FROM platform_operators WHERE user_id = $1`, [U.admin.sub])
      }
    })
  })

  describe('published reports serve the frozen copy', () => {
    let frozenId = ''
    let legacyId = ''
    beforeAll(async () => {
      const period = await one(`SELECT id FROM reporting_periods WHERE org_id = $1 LIMIT 1`, [CN_ORG])
      // A renderer input as publishing stores it (report_artifacts.snapshot).
      const input = {
        locale: 'zh',
        org: { name: 'Aeiforo（中国）控股集团' },
        framework: { id: 'cn-sse', code: 'SSE', name: '可持续发展报告指引' },
        period: { label: '2026 年度', year: 2026 },
        metrics: [
          {
            gri_code: 'CNSSE-1',
            line_item: 'Frozen metric',
            section: 'S',
            subsection: '',
            unit: 't',
            value: 42,
            entity_count: 1,
          },
        ],
        narratives: [],
        contentIndex: [],
        assurance: null,
        verification: { token: 'vt-frozen', baseUrl: 'http://localhost', qrPngDataUrl: '' },
        publishedBy: 'IT',
        publishedAt: new Date().toISOString(),
      }
      const a = await one(
        `INSERT INTO report_artifacts (org_id, period_id, framework_id, version, is_draft, verification_token, snapshot)
        VALUES ($1, $2, 'cn-sse', 1, false, 'vt-frozen', $3::jsonb) RETURNING id`,
        [CN_ORG, period.id, JSON.stringify(input)],
      )
      frozenId = String(a.id)
      const b = await one(
        `INSERT INTO report_artifacts (org_id, period_id, framework_id, version, is_draft, verification_token)
        VALUES ($1, $2, 'cn-sse', 2, false, 'vt-legacy') RETURNING id`,
        [CN_ORG, period.id],
      )
      legacyId = String(b.id)
      await q(
        `INSERT INTO report_share_links (org_id, report_id, token) VALUES ($1, $2, 'share-frozen'), ($1, $3, 'share-legacy')`,
        [CN_ORG, frozenId, legacyId],
      )
      // Live data changes after publishing must not show through.
      await q(`UPDATE question_assignments SET value = 999999 WHERE org_id = $1 AND framework_id = 'cn-sse'`, [CN_ORG])
    })

    it('public link returns the snapshot, not live values', async () => {
      const r = await call('reports/index', { query: { view: 'public', token: 'share-frozen' } })
      expect(r.statusCode).toBe(200)
      const metrics = (r.body as { report: { metrics: Array<{ value: number; line_item: string }> } }).report.metrics
      expect(metrics).toEqual([expect.objectContaining({ line_item: 'Frozen metric', value: 42 })])
      const legacy = await call('reports/index', { query: { view: 'public', token: 'share-legacy' } })
      expect((legacy.body as { report: { metrics: unknown[]; snapshotAvailable: boolean } }).report).toMatchObject({
        metrics: [],
        snapshotAvailable: false,
      })
    })

    it('DOCX renders from the snapshot; pre-snapshot artefacts get 409', async () => {
      const ok = await call('reports/index', { as: 'zhou', query: { view: 'artifact-docx', id: frozenId } })
      expect(ok.statusCode).toBe(200)
      expect(ok.headers['content-type']).toMatch(/wordprocessingml/)
      const legacy = await call('reports/index', { as: 'zhou', query: { view: 'artifact-docx', id: legacyId } })
      expect(legacy.statusCode).toBe(409)
      // Other tenants can't fetch it.
      expect(
        (await call('reports/index', { as: 'admin', query: { view: 'artifact-docx', id: frozenId } })).statusCode,
      ).toBe(404)
    })

    it('iXBRL export resolves the period (reporting_periods) instead of failing', async () => {
      const r = await call('reports/[id]/ixbrl', { as: 'zhou', query: { id: frozenId } })
      expect(r.statusCode).toBe(200)
    })
  })

  describe('tenant creation', () => {
    // Organisations are provisioned by a platform operator (api/platform/tenants,
    // covered with residency checks in tenancy-onboarding.integration.test.ts).
    it('register only accepts invitations (new organisations come from /api/auth/signup)', async () => {
      await q(`TRUNCATE rate_limit_buckets`)
      const r = await call('auth/register', {
        method: 'POST',
        body: { email: 'eu@x.test', name: 'EU', password: 'secret-123', region: 'eu' },
      })
      expect(r.statusCode).toBe(400)
      expect(r.body).toMatchObject({ code: 'invitation_required' })
    })
  })
})
