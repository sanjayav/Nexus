/**
 * Reporting-year lookups for the collection pipeline (region database).
 * Years are created by the period lifecycle (server/collection/periodYear.ts);
 * these queries only read. Typed rows only; no request objects.
 */
import type { Sql } from '../platform/db.js'

export interface ActiveReportingYear {
  id: string
  year: number
  status: string
  period_id: string | null
}

/**
 * The organisation's current open reporting year: the year of its active
 * period wins (latest active period first); otherwise 'active' before
 * 'setup', latest year within a status. Published years never qualify.
 */
export async function activeReportingYear(sql: Sql, orgId: string): Promise<ActiveReportingYear | undefined> {
  // `to_jsonb(rp) ->> 'reporting_year_id'` keeps this valid before the column exists.
  const rows = (await sql`
    SELECT ry.id, ry.year, ry.status, rp.id AS period_id
    FROM reporting_year ry
    LEFT JOIN reporting_periods rp
      ON rp.org_id = ry.organisation_id
     AND rp.status = 'active'
     AND COALESCE((to_jsonb(rp) ->> 'reporting_year_id')::uuid = ry.id, rp.year = ry.year)
    WHERE ry.organisation_id = ${orgId}
      AND ry.status IN ('active', 'setup')
    ORDER BY (rp.id IS NOT NULL) DESC, rp.year DESC NULLS LAST,
             (ry.status = 'active') DESC, ry.year DESC
    LIMIT 1
  `) as ActiveReportingYear[]
  return rows.at(0)
}
