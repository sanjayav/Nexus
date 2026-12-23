/**
 * Calendar dates and the demo seed — real handlers on a throwaway Postgres,
 * with the process in a time zone east of UTC (Asia/Singapore, UTC+8), where
 * a DATE read as local midnight used to come back a day early.
 *
 *   NEXUS_TEST_PG_URL=postgresql://<you>@localhost:5432/postgres npm run test:pg
 *
 * Covers: DATE and DATE[] arrive as 'YYYY-MM-DD' strings; a green-power
 * certificate period round-trips unchanged; demo due dates are relative to
 * the seed day (some upcoming, some overdue); GRI is enabled for the demo
 * organisation; its residual-mix factor drives market-based Scope 2; each demo
 * organisation stores the time zone its deadlines are counted in.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { pgDescribe, createTestDb, invoke, type CallInit, type Query, type TestDb } from './pgHarness'

process.env.TZ = 'Asia/Singapore'

const DEMO_ORG = '00000000-0000-0000-0000-000000000001'
const CN_ORG = '00000000-0000-0000-0000-0000000c0001'
const ADMIN = { sub: '00000000-0000-0000-0000-000000000100', email: 'admin@aeiforo.com' }

describe('demo due dates (pure)', () => {
  it('moves an authored date by the distance between the story day and the seed day', async () => {
    const { shiftDue, pastStamp } = await import('../../../db/seeds/demo/dates')
    expect(shiftDue('2026-06-01', '2026-05-28', '2026-12-22')).toBe('2026-12-26')
    expect(shiftDue('2026-05-15', '2026-05-28', '2026-12-22')).toBe('2026-12-09')
    expect(shiftDue('2026-05-28', '2026-05-28', '2027-03-01')).toBe('2027-03-01')
    // A timestamp derived from a future due date is capped at now.
    const now = new Date('2026-12-22T08:00:00Z')
    expect(pastStamp('2026-12-30', 0, now)).toBe(now.toISOString())
    expect(pastStamp('2026-12-10', 3, now)).toBe('2026-12-07T00:00:00.000Z')
    expect(() => shiftDue('26-1-1', '2026-05-28')).toThrow()
  })
})

pgDescribe('calendar dates and demo seed (real Postgres, TZ=Asia/Singapore)', () => {
  let db: TestDb
  let q: Query
  let token = ''
  const call = async (init: CallInit) =>
    invoke((await import('../../../api/green-certificates')).default, { bearer: token, ...init })

  beforeAll(async () => {
    db = await createTestDb('dates', { cn: true })
    q = db.q
    const { signToken } = await import('../../../server/auth/tokens')
    token = await signToken({ sub: ADMIN.sub, org: DEMO_ORG, email: ADMIN.email, org_region: 'us' })
  }, 240_000)
  afterAll(async () => {
    await db.close()
  })

  it('runs east of UTC', () => {
    expect(new Date(2026, 2, 1).getTimezoneOffset()).toBe(-480)
  })

  it('DATE and DATE[] arrive as YYYY-MM-DD strings, never shifted', async () => {
    const [row] = await q(`SELECT '2026-03-01'::date AS d, ARRAY['2026-01-01'::date, NULL, '2026-12-31'::date] AS a,
                                  '2026-03-01 00:00:00+00'::timestamptz AS ts`)
    expect(row.d).toBe('2026-03-01')
    expect(row.a).toEqual(['2026-01-01', null, '2026-12-31'])
    // Timestamps are still Date objects (an instant, not a calendar day).
    expect(row.ts).toBeInstanceOf(Date)
  })

  it('a green-power certificate period comes back exactly as entered', async () => {
    const created = await call({
      method: 'POST',
      body: {
        kind: 'eac',
        instrument_type: 'gec',
        mwh: 1200,
        period_start: '2026-03-01',
        period_end: '2026-03-31',
        certificate_id: 'GEC-TZ-0001',
      },
    })
    expect(created.statusCode, JSON.stringify(created.body)).toBe(201)
    expect(created.body.certificate).toMatchObject({ period_start: '2026-03-01', period_end: '2026-03-31' })

    const list = await call({ query: { year: '2026', kind: 'eac' } })
    expect(list.statusCode).toBe(200)
    const cert = (list.body.certificates as Array<Record<string, unknown>>).find(
      (c) => c.certificate_id === 'GEC-TZ-0001',
    )
    expect(cert).toMatchObject({ period_start: '2026-03-01', period_end: '2026-03-31' })
  })

  it('demo due dates are relative to the seed day: open work is partly upcoming, partly overdue', async () => {
    const [n] = await q(
      `
      SELECT COUNT(*) FILTER (WHERE due_date >= CURRENT_DATE)::int AS upcoming,
             COUNT(*) FILTER (WHERE due_date <  CURRENT_DATE)::int AS overdue
        FROM question_assignments
       WHERE org_id = $1 AND status IN ('not_started','in_progress','rejected') AND due_date IS NOT NULL`,
      [DEMO_ORG],
    )
    expect(n.overdue as number).toBeGreaterThan(0)
    expect(n.upcoming as number).toBeGreaterThan(n.overdue as number)
  })

  it("deadline day counts follow each demo client's calendar: London for the global demo, Shanghai for Aeiforo", async () => {
    const rows = await q(
      `SELECT org_id::text, market, timezone FROM org_settings WHERE org_id = ANY($1::uuid[]) ORDER BY market`,
      [[DEMO_ORG, CN_ORG]],
    )
    expect(rows).toEqual([
      { org_id: CN_ORG, market: 'cn', timezone: 'Asia/Shanghai' },
      { org_id: DEMO_ORG, market: 'global', timezone: 'Europe/London' },
    ])
    const { effectiveSettings, loadOrgSettings } = await import('../../../server/tenancy/orgSettings')
    const sql = (await import('../../../server/platform/db')).getDb()
    expect(effectiveSettings(await loadOrgSettings(sql, DEMO_ORG)).timezone).toBe('Europe/London')
    expect(effectiveSettings(await loadOrgSettings(sql, CN_ORG)).timezone).toBe('Asia/Shanghai')
  })

  it('GRI is enabled for the global demo organisation (every demo assignment is a GRI disclosure)', async () => {
    const rows = await q(`SELECT enabled FROM org_framework_enablement WHERE org_id = $1 AND framework_id = 'gri'`, [
      DEMO_ORG,
    ])
    expect(rows).toEqual([{ enabled: true }])
  })

  it('the demo organisation has a residual-mix factor, used for market-based Scope 2', async () => {
    const [ef] = await q(
      `SELECT co2e_per_unit::float AS f FROM emission_factors
                           WHERE org_id = $1 AND scope = 2 AND subcategory = 'grid_market_based'`,
      [DEMO_ORG],
    )
    expect(ef.f).toBe(0.4987)
    const totals = await call({ query: { year: '2026', view: 'totals' } })
    expect(totals.statusCode, JSON.stringify(totals.body)).toBe(200)
    const s2 = totals.body.market_based_scope2 as {
      purchased_mwh: number | null
      residual_factor_kg_per_kwh: number | null
      market_based_tco2e: number | null
    }
    expect(s2.residual_factor_kg_per_kwh).toBe(0.4987)
    expect(s2.purchased_mwh).toBeGreaterThan(0)
    expect(s2.market_based_tco2e).toBeGreaterThan(0)
    // A what-if factor in the query still wins.
    const whatIf = await call({ query: { year: '2026', view: 'totals', residual_factor: '0.3' } })
    expect((whatIf.body.market_based_scope2 as typeof s2).residual_factor_kg_per_kwh).toBe(0.3)
  })
})
