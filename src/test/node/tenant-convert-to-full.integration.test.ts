/**
 * POST /api/platform/tenants?id=&action=convert-to-full against a real
 * Postgres: an operator makes a trial organisation a full-platform customer
 * from the console. One transaction sets the plan (and seat limit), clears
 * the trial end, closes any open full-platform request as 'converted' and
 * audits both sides; the client's admin is then emailed.
 *
 *   NEXUS_TEST_PG_URL=postgresql://<you>@localhost:5432/<any db> npm run test:pg
 */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest'
import { createTestDb, invoke, pgDescribe, type CallInit, type TestDb } from './pgHarness'

interface Mail {
  to: string[]
  subject: string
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

const PLATFORM_ORG = '00000000-0000-0000-0000-0000000a0000'
const OPERATOR = { sub: '00000000-0000-0000-0000-0000000a0901', email: 'it.convert@nexus.test' }
const ADMIN = { sub: '00000000-0000-0000-0000-0000000b0901', email: 'cfo@trial-co.test' }

let db: TestDb
let opToken = ''
let tenantId = ''

const route = async () => (await import('../../../api/platform/tenants')).default
const tenants = async (init: CallInit) => invoke(await route(), { bearer: opToken, ...init })
const convert = (id: string, body: unknown) =>
  tenants({ method: 'POST', query: { id, action: 'convert-to-full' }, body })
const one = async (text: string, params: unknown[] = []) => (await db.q(text, params))[0]

pgDescribe('platform console: convert a trial to the full platform (real Postgres)', () => {
  beforeAll(async () => {
    db = await createTestDb('convert')
    process.env.SMTP_HOST = 'smtp.test'
    process.env.SMTP_PORT = '587'
    process.env.EMAIL_FROM = 'Nexus <nexus@nexus.test>'
    process.env.APP_BASE_URL = 'https://nexus.test'
    delete process.env.RESEND_API_KEY

    await db.q(`INSERT INTO users (id, org_id, email, name, password_hash) VALUES ($1, $2, $3, 'IT Convert', 'x')`, [
      OPERATOR.sub,
      PLATFORM_ORG,
      OPERATOR.email,
    ])
    await db.q(`INSERT INTO platform_operators (user_id, granted_by) VALUES ($1, 'test')`, [OPERATOR.sub])
    const { signToken } = await import('../../../server/auth/tokens')
    opToken = await signToken({ sub: OPERATOR.sub, org: PLATFORM_ORG, email: OPERATOR.email, org_region: 'us' })

    // A dated trial with one admin and an open full-platform request.
    const p = await tenants({
      method: 'POST',
      body: {
        name: 'Trial Co',
        market: 'global',
        plan: 'trial',
        seatLimit: 5,
        frameworks: ['gri'],
        admin: { name: 'Trial Admin', email: 'first.admin@trial-co.test' },
      },
    })
    expect(p.statusCode).toBe(201)
    tenantId = String((p.body.tenant as { id: string }).id)
    await db.q(
      `UPDATE organisations SET trial_ends_at = now() + interval '5 days', trial_started_at = now() - interval '9 days' WHERE id = $1`,
      [tenantId],
    )
    await db.q(
      `INSERT INTO users (id, org_id, email, name, password_hash, is_active) VALUES ($1, $2, $3, 'Chen CFO', 'x', true)`,
      [ADMIN.sub, tenantId, ADMIN.email],
    )
    await db.q(
      `INSERT INTO user_roles (user_id, role_id) SELECT $1, id FROM roles WHERE org_id = $2 AND slug = 'platform_admin'`,
      [ADMIN.sub, tenantId],
    )
    await db.q(
      `INSERT INTO upgrade_requests (org_id, requested_by, seats, message) VALUES ($1, $2, 40, 'Ready to roll out')`,
      [tenantId, ADMIN.sub],
    )
  }, 180_000)

  afterAll(async () => {
    await db?.close()
  })

  it('validates the plan and the seat count', async () => {
    expect((await convert(tenantId, { plan: 'trial' })).statusCode).toBe(400)
    expect((await convert(tenantId, { plan: 'standard', seats: 0 })).statusCode).toBe(400)
    expect((await convert(tenantId, { plan: 'standard', reason: 'x'.repeat(501) })).statusCode).toBe(400)
    expect((await convert('00000000-0000-4000-8000-00000000dead', { plan: 'standard' })).statusCode).toBe(404)
  })

  it('converts a trial: plan, seats, trial end cleared, request closed, client emailed', async () => {
    outbox.length = 0
    const r = await convert(tenantId, { plan: 'enterprise', seats: 40, reason: 'Signed order form #2026-118' })
    expect(r.statusCode).toBe(200)
    expect(r.body.clientEmailed).toBe(true)
    expect(r.body.tenant).toMatchObject({
      id: tenantId,
      plan: 'enterprise',
      seatLimit: 40,
      trialEndsAt: null,
      upgradeRequested: false,
    })
    expect(r.body.closedRequestIds).toHaveLength(1)

    const org = await one(`SELECT plan, seat_limit, trial_ends_at FROM organisations WHERE id = $1`, [tenantId])
    expect(org).toMatchObject({ plan: 'enterprise', seat_limit: 40, trial_ends_at: null })

    const req = await one(`SELECT status, handled_by, handled_at FROM upgrade_requests WHERE org_id = $1`, [tenantId])
    expect(req).toMatchObject({ status: 'converted', handled_by: OPERATOR.sub })
    expect(req.handled_at).not.toBeNull()

    expect(outbox.some((m) => m.to.includes(ADMIN.email))).toBe(true)
  })

  it('writes the operator audit and the tenant audit', async () => {
    const op = await one(
      `SELECT operator_email, details FROM platform_audit_log WHERE target_org_id = $1 AND action = 'tenant.convert_full_platform'`,
      [tenantId],
    )
    expect(op.operator_email).toBe(OPERATOR.email)
    expect(op.details).toMatchObject({
      plan: 'enterprise',
      seatLimit: 40,
      previousPlan: 'trial',
      reason: 'Signed order form #2026-118',
      source: 'console',
    })
    expect((op.details as { previousTrialEnd: string | null }).previousTrialEnd).not.toBeNull()

    const tenantAudit = await one(
      `SELECT user_id, details FROM audit_log WHERE org_id = $1 AND action = 'tenant.full_platform_activated'`,
      [tenantId],
    )
    expect(tenantAudit.user_id).toBe(OPERATOR.sub)
    expect(tenantAudit.details).toMatchObject({ plan: 'enterprise', operator: OPERATOR.email })
  })

  it('answers 409 not_on_trial once the organisation is no longer on a trial, and changes nothing', async () => {
    const r = await convert(tenantId, { plan: 'standard', seats: 3 })
    expect(r.statusCode).toBe(409)
    expect(r.body.code).toBe('not_on_trial')
    expect(await one(`SELECT plan, seat_limit FROM organisations WHERE id = $1`, [tenantId])).toMatchObject({
      plan: 'enterprise',
      seat_limit: 40,
    })
    const audits = await db.q(
      `SELECT 1 FROM platform_audit_log WHERE target_org_id = $1 AND action = 'tenant.convert_full_platform'`,
      [tenantId],
    )
    expect(audits).toHaveLength(1)
  })

  it('keeps the seat limit when none is given, and works without an open request', async () => {
    const p = await tenants({
      method: 'POST',
      body: {
        name: 'Second Trial',
        market: 'global',
        plan: 'trial',
        seatLimit: 12,
        frameworks: ['gri'],
        admin: { name: 'A', email: 'second.admin@trial-co.test' },
      },
    })
    const id = String((p.body.tenant as { id: string }).id)
    const r = await convert(id, { plan: 'standard' })
    expect(r.statusCode).toBe(200)
    expect(r.body).toMatchObject({
      tenant: { plan: 'standard', seatLimit: 12 },
      closedRequestIds: [],
      clientEmailed: false,
    })
  })

  it('is operator-only', async () => {
    const { signToken } = await import('../../../server/auth/tokens')
    const adminToken = await signToken({ sub: ADMIN.sub, org: tenantId, email: ADMIN.email, org_region: 'us' })
    const r = await invoke(await route(), {
      method: 'POST',
      bearer: adminToken,
      query: { id: tenantId, action: 'convert-to-full' },
      body: { plan: 'standard' },
    })
    expect(r.statusCode).toBe(403)
  })
})

describe('convert-to-full contract', () => {
  it('is registered on the console', async () => {
    const { tenantActions } = await import('../../../server/platform/tenants/registry')
    expect(tenantActions['convert-to-full'].permission).toBe('platform.tenants')
  })
})
