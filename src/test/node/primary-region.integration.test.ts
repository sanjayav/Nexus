/**
 * A deployment whose DATABASE_URL is the Singapore database
 * (PRIMARY_DATA_REGION=apac), on a throwaway Postgres:
 *  - health and the operator console report apac as the primary region;
 *  - self-serve sign-up creates the organisation in apac;
 *  - an organisation still labelled 'us' (data not yet relabelled) fails
 *    closed with 503 region_unavailable instead of reading another region;
 *  - the operator relabel (server/platform/regionRelabel.ts) moves the label,
 *    writes platform audit rows, and the organisation works again.
 */
import { it, expect, beforeAll, afterAll } from 'vitest'
import { pgDescribe, createTestDb, invoke, type CallInit, type Query, type TestDb } from './pgHarness'

const DEMO_ORG = '00000000-0000-0000-0000-000000000001'
const ADMIN = { email: 'admin@aeiforo.com', password: 'demo2026' }
const OPS = { email: 'ops@aeiforo.com', password: 'demo2026' }

const routes = {
  health: () => import('../../../api/health'),
  login: () => import('../../../api/auth/login'),
  signup: () => import('../../../api/auth/signup'),
  org: () => import('../../../api/org'),
  tenants: () => import('../../../api/platform/tenants'),
}
type RouteName = keyof typeof routes
const call = async (r: RouteName, init: CallInit = {}) => invoke((await routes[r]()).default, init)

let db: TestDb
let q: Query
let n = 0
const ip = () => `10.7.0.${++n}`

async function token(u: { email: string; password: string }): Promise<string> {
  const r = await call('login', { method: 'POST', body: u, ip: ip() })
  expect(r.statusCode, JSON.stringify(r.body)).toBe(200)
  return r.body.token as string
}

pgDescribe('PRIMARY_DATA_REGION=apac (real Postgres)', () => {
  beforeAll(async () => {
    db = await createTestDb('apac')
    q = db.q
    process.env.PRIMARY_DATA_REGION = 'apac'
    delete process.env.DATABASE_URL_US
    delete process.env.SIGNUP_REGION
  }, 240_000)
  afterAll(async () => {
    delete process.env.PRIMARY_DATA_REGION
    await db.close()
  })

  it('health reports apac as the primary (and only) configured region', async () => {
    const r = await call('health')
    expect(r.body.dataRegions).toEqual({ primary: 'apac', configured: ['apac'] })
  })

  it('the operator console offers only configured regions, primary first', async () => {
    const r = await call('tenants', { bearer: await token(OPS), query: { view: 'meta' } })
    expect(r.statusCode, JSON.stringify(r.body)).toBe(200)
    expect(r.body).toMatchObject({ primaryRegion: 'apac', regions: ['apac'] })
  })

  it('self-serve sign-up creates the organisation in apac', async () => {
    const email = 'founder@sg-signup.test'
    const start = await call('signup', {
      method: 'POST',
      ip: ip(),
      body: {
        name: 'Wei Lin',
        email,
        company: 'Lion City Foods',
        password: 'Correct-horse-1',
        market: 'global',
        locale: 'en',
        consent: true,
      },
    })
    expect(start.statusCode, JSON.stringify(start.body)).toBe(202)
    const verify = await call('signup', {
      method: 'POST',
      ip: ip(),
      query: { action: 'verify' },
      body: { verificationId: start.body.verificationId, code: '000000' },
    })
    expect(verify.statusCode, JSON.stringify(verify.body)).toBe(201)
    const org = (
      await q(
        `SELECT o.region, s.data_residency_region FROM users u JOIN organisations o ON o.id = u.org_id
                          JOIN org_settings s ON s.org_id = o.id WHERE u.email = $1`,
        [email],
      )
    )[0]
    expect(org).toMatchObject({ region: 'apac', data_residency_region: 'apac' })
  })

  it("an organisation still labelled 'us' fails closed until it is relabelled", async () => {
    await q(`UPDATE organisations SET region = 'us' WHERE id = $1`, [DEMO_ORG])
    const before = await call('org', { bearer: await token(ADMIN), query: { view: 'entities' } })
    expect(before.statusCode).toBe(503)
    expect(before.body).toMatchObject({ code: 'region_unavailable' })

    const { getDb } = await import('../../../server/platform/db')
    const { planRelabel, applyRelabel } = await import('../../../server/platform/regionRelabel')
    const plan = await planRelabel(getDb(), 'us', 'apac')
    expect(plan.organisations.map((o) => o.id)).toContain(DEMO_ORG)
    const result = await applyRelabel(getDb(), plan, {
      email: 'ops@aeiforo.com',
      reason: 'moved to Supabase Singapore',
    })
    expect(result.updated).toBe(plan.organisations.length)
    const audit = await q(
      `SELECT details FROM platform_audit_log WHERE action = 'tenant.region_relabelled' AND target_org_id = $1`,
      [DEMO_ORG],
    )
    expect(audit).toHaveLength(1)
    expect(audit[0].details).toMatchObject({ from: 'us', to: 'apac' })
    const ids = plan.organisations.map((o) => o.id)
    expect(
      (
        await q(
          `SELECT count(*)::int AS n FROM org_settings WHERE org_id = ANY($1::uuid[]) AND data_residency_region IS DISTINCT FROM 'apac'`,
          [ids],
        )
      )[0].n,
    ).toBe(0)
    expect((await planRelabel(getDb(), 'us', 'apac')).organisations).toHaveLength(0)

    // The token carries the old label; a new sign-in reads the new one.
    const after = await call('org', { bearer: await token(ADMIN), query: { view: 'entities' } })
    expect(after.statusCode, JSON.stringify(after.body)).toBe(200)
  })
})
