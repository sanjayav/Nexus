/**
 * GET /api/dashboard — emissions overview for the caller's organisation:
 * current-year KPIs, scope split, monthly trend, facility performance (with
 * year-on-year change) and, for callers holding `audit.view` only, the ten
 * latest audit-log entries.
 *
 * Emission figures come from the organisation's region database; the audit
 * trail lives on the control plane (server/platform/audit.ts).
 */
import type { Sql } from '../platform/db.js'
import { listAuditEntries, type AuditEntryRow } from '../audit/repo.js'

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const SCOPE_LABELS: Record<string, string> = { '1': 'Scope 1', '2': 'Scope 2', '3': 'Scope 3' }

/** Entries the overview shows (the explorer at /api/audit pages through the rest). */
export const RECENT_AUDIT_LIMIT = 10

type Numeric = string | number | null
interface ScopeTotals {
  total: Numeric
  scope1: Numeric
  scope2: Numeric
  scope3: Numeric
}
interface ScopeValue {
  name: Numeric
  value: Numeric
}
interface MonthRow {
  period_month: Numeric
  scope1: Numeric
  scope2: Numeric
  scope3: Numeric
}
interface CountRow {
  count: Numeric
}
interface TotalRow {
  total: Numeric
}
interface FacilityRow extends ScopeTotals {
  name: string
  production_volume: Numeric
  previous_total: Numeric
}

/** An audit entry on the overview: what happened, when, by whom. No IP address or actor email. */
export type RecentAuditEntry = Pick<
  AuditEntryRow,
  'id' | 'user_id' | 'user_name' | 'action' | 'resource_type' | 'resource_id' | 'details' | 'created_at'
>

export interface DashboardOverview {
  kpi: {
    totalEmissions: number
    scope1: number
    scope2: number
    scope3: number
    facilityCount: number
    yoyChange: number
    intensity: number
    dataPointsVerified: number
  }
  scopeBreakdown: Array<{ name: string; value: number }>
  monthlyTrend: Array<{ month: string; scope1: number; scope2: number; scope3: number }>
  /** Empty unless the caller holds `audit.view`. */
  recentActivity: RecentAuditEntry[]
  facilityPerformance: Array<{
    name: string
    scope1: number
    scope2: number
    scope3: number
    total: number
    intensity: number
    yoyChange: number
  }>
}

const rows = async <T>(q: PromiseLike<unknown>): Promise<T[]> => (await q) as T[]
const n = (v: Numeric | undefined): number => Number(v ?? 0) || 0
const yoy = (current: number, previous: number): number => (previous > 0 ? ((current - previous) / previous) * 100 : 0)
const round = (v: number, places: number): number => Math.round(v * 10 ** places) / 10 ** places

// ── Queries (region database) ───────────────────────────────────────────────

function yearTotals(sql: Sql, orgId: string, year: number) {
  // Scope is stored as int 1/2/3.
  return rows<ScopeTotals>(sql`
    SELECT
      COALESCE(SUM(co2e_tonnes), 0) AS total,
      COALESCE(SUM(CASE WHEN scope = 1 THEN co2e_tonnes ELSE 0 END), 0) AS scope1,
      COALESCE(SUM(CASE WHEN scope = 2 THEN co2e_tonnes ELSE 0 END), 0) AS scope2,
      COALESCE(SUM(CASE WHEN scope = 3 THEN co2e_tonnes ELSE 0 END), 0) AS scope3
    FROM activity_data
    WHERE org_id = ${orgId} AND period_year = ${year}
  `)
}

function scopeSplit(sql: Sql, orgId: string, year: number) {
  return rows<ScopeValue>(sql`
    SELECT scope AS name, COALESCE(SUM(co2e_tonnes), 0) AS value
    FROM activity_data
    WHERE org_id = ${orgId} AND period_year = ${year}
    GROUP BY scope
    ORDER BY scope
  `)
}

function activeFacilityCount(sql: Sql, orgId: string) {
  return rows<CountRow>(sql`SELECT COUNT(*) AS count FROM facilities WHERE org_id = ${orgId} AND is_active = true`)
}

/** Verified data points: approved or anchored activity rows. */
function verifiedCount(sql: Sql, orgId: string) {
  return rows<CountRow>(sql`
    SELECT COUNT(*) AS count FROM activity_data
    WHERE org_id = ${orgId} AND status IN ('approved', 'anchored')
  `)
}

function monthly(sql: Sql, orgId: string, year: number) {
  return rows<MonthRow>(sql`
    SELECT
      period_month,
      COALESCE(SUM(CASE WHEN scope = 1 THEN co2e_tonnes ELSE 0 END), 0) AS scope1,
      COALESCE(SUM(CASE WHEN scope = 2 THEN co2e_tonnes ELSE 0 END), 0) AS scope2,
      COALESCE(SUM(CASE WHEN scope = 3 THEN co2e_tonnes ELSE 0 END), 0) AS scope3
    FROM activity_data
    WHERE org_id = ${orgId} AND period_year = ${year} AND period_month IS NOT NULL
    GROUP BY period_month
    ORDER BY period_month
  `)
}

function facilityPerformance(sql: Sql, orgId: string, year: number, previous: number) {
  return rows<FacilityRow>(sql`
    SELECT
      f.name,
      f.production_volume,
      COALESCE(SUM(CASE WHEN ad.period_year = ${year} AND ad.scope = 1 THEN ad.co2e_tonnes ELSE 0 END), 0) AS scope1,
      COALESCE(SUM(CASE WHEN ad.period_year = ${year} AND ad.scope = 2 THEN ad.co2e_tonnes ELSE 0 END), 0) AS scope2,
      COALESCE(SUM(CASE WHEN ad.period_year = ${year} AND ad.scope = 3 THEN ad.co2e_tonnes ELSE 0 END), 0) AS scope3,
      COALESCE(SUM(CASE WHEN ad.period_year = ${year} THEN ad.co2e_tonnes ELSE 0 END), 0) AS total,
      COALESCE(SUM(CASE WHEN ad.period_year = ${previous} THEN ad.co2e_tonnes ELSE 0 END), 0) AS previous_total
    FROM facilities f
    LEFT JOIN activity_data ad
      ON ad.facility_id = f.id AND ad.period_year IN (${year}, ${previous})
    WHERE f.org_id = ${orgId} AND f.is_active = true
    GROUP BY f.id, f.name, f.production_volume
    ORDER BY total DESC
  `)
}

function productionTotal(sql: Sql, orgId: string) {
  return rows<TotalRow>(sql`
    SELECT COALESCE(SUM(production_volume), 0) AS total
    FROM facilities
    WHERE org_id = ${orgId} AND is_active = true
  `)
}

// ── Assembly ────────────────────────────────────────────────────────────────

export interface OverviewInput {
  /** Region database of the organisation. */
  sql: Sql
  /** Control-plane database (audit log). */
  db: Sql
  orgId: string
  /** Whether the caller holds `audit.view`; without it no audit entry is read. */
  canViewAudit: boolean
  now?: Date
}

const NO_AUDIT: Promise<RecentAuditEntry[]> = Promise.resolve([])

async function recentAudit(db: Sql, orgId: string): Promise<RecentAuditEntry[]> {
  const entries = await listAuditEntries(
    db,
    orgId,
    { from: null, to: null, actorId: null, actions: [], resourceTypes: [] },
    RECENT_AUDIT_LIMIT,
    0,
  )
  return entries.map((e) => ({
    id: e.id,
    user_id: e.user_id,
    user_name: e.user_name,
    action: e.action,
    resource_type: e.resource_type,
    resource_id: e.resource_id,
    details: e.details,
    created_at: e.created_at,
  }))
}

export async function loadOverview(input: OverviewInput): Promise<DashboardOverview> {
  const { sql, db, orgId } = input
  const currentYear = (input.now ?? new Date()).getFullYear()
  const previousYear = currentYear - 1

  const [totals, split, previousTotals, facilities, verified, months, audit, perf, production] = await Promise.all([
    yearTotals(sql, orgId, currentYear),
    scopeSplit(sql, orgId, currentYear),
    yearTotals(sql, orgId, previousYear),
    activeFacilityCount(sql, orgId),
    verifiedCount(sql, orgId),
    monthly(sql, orgId, currentYear),
    input.canViewAudit ? recentAudit(db, orgId) : NO_AUDIT,
    facilityPerformance(sql, orgId, currentYear, previousYear),
    productionTotal(sql, orgId),
  ])

  const current = totals.at(0)
  const totalEmissions = n(current?.total)
  const totalProduction = n(production.at(0)?.total)

  const byMonth = new Map<number, { scope1: number; scope2: number; scope3: number }>()
  for (const row of months)
    byMonth.set(n(row.period_month), { scope1: n(row.scope1), scope2: n(row.scope2), scope3: n(row.scope3) })

  return {
    kpi: {
      totalEmissions,
      scope1: n(current?.scope1),
      scope2: n(current?.scope2),
      scope3: n(current?.scope3),
      facilityCount: n(facilities.at(0)?.count),
      yoyChange: round(yoy(totalEmissions, n(previousTotals.at(0)?.total)), 2),
      intensity: totalProduction > 0 ? round(totalEmissions / totalProduction, 3) : 0,
      dataPointsVerified: n(verified.at(0)?.count),
    },
    scopeBreakdown: split.map((s) => ({ name: SCOPE_LABELS[String(s.name)] ?? String(s.name), value: n(s.value) })),
    monthlyTrend: MONTH_NAMES.map((month, i) => {
      const m = byMonth.get(i + 1)
      return { month, scope1: m?.scope1 ?? 0, scope2: m?.scope2 ?? 0, scope3: m?.scope3 ?? 0 }
    }),
    recentActivity: audit,
    facilityPerformance: perf.map((f) => {
      const total = n(f.total)
      const prod = n(f.production_volume)
      return {
        name: f.name,
        scope1: n(f.scope1),
        scope2: n(f.scope2),
        scope3: n(f.scope3),
        total,
        intensity: prod > 0 ? total / prod : 0,
        yoyChange: round(yoy(total, n(f.previous_total)), 2),
      }
    }),
  }
}
