/**
 * Data-residency relabel for a database move (e.g. the Singapore cut-over).
 *
 * When every tenant's data has been copied into the PRIMARY_DATA_REGION
 * database (DATABASE_URL), organisations still labelled with the old region
 * (default 'us') must be relabelled, or residency checks and the UI would show
 * a region the data no longer lives in. This rewrites, per organisation,
 * organisations.region and org_settings.data_residency_region, and writes one
 * platform_audit_log row per organisation, all in one transaction.
 *
 * Operator-only: run from scripts/relabel-region.ts against the database
 * directly, never through the API. Dry run unless `apply` is set.
 */
import type { Region } from '../../shared/regions.js'
import type { Sql } from './db.js'

export interface RelabelPlan {
  from: Region
  to: Region
  organisations: Array<{ id: string; name: string; region: string | null }>
}

export interface RelabelResult extends RelabelPlan {
  applied: boolean
  updated: number
}

/** Organisations labelled `from` (or with no region, which reads as `from` when it is the legacy default). */
export async function planRelabel(sql: Sql, from: Region, to: Region): Promise<RelabelPlan> {
  if (from === to) return { from, to, organisations: [] }
  const includeNull = from === 'us'
  const rows = (await sql`
    SELECT id, name, region FROM organisations
     WHERE region = ${from} OR (${includeNull} AND region IS NULL)
     ORDER BY name
  `) as Array<{ id: string; name: string; region: string | null }>
  return { from, to, organisations: rows }
}

/** Apply the plan in one transaction with an audit row per organisation. */
export async function applyRelabel(
  sql: Sql,
  plan: RelabelPlan,
  operator: { email: string; userId?: string | null; reason: string },
): Promise<RelabelResult> {
  if (plan.organisations.length === 0) return { ...plan, applied: true, updated: 0 }
  const ids = plan.organisations.map((o) => o.id)
  const includeNull = plan.from === 'us'
  const out = (await sql.transaction((tx) => [
    tx`UPDATE organisations SET region = ${plan.to}
        WHERE id = ANY(${ids}::uuid[]) AND (region = ${plan.from} OR (${includeNull} AND region IS NULL))
        RETURNING id`,
    tx`UPDATE org_settings SET data_residency_region = ${plan.to}
        WHERE org_id = ANY(${ids}::uuid[])`,
    tx`INSERT INTO platform_audit_log (operator_user_id, operator_email, action, target_org_id, details)
       SELECT ${operator.userId ?? null}::uuid, ${operator.email}, 'tenant.region_relabelled', o.id,
              jsonb_build_object('from', ${plan.from}::text, 'to', ${plan.to}::text, 'reason', ${operator.reason}::text, 'tool', 'scripts/relabel-region.ts')
         FROM unnest(${ids}::uuid[]) AS o(id)`,
  ])) as [Array<{ id: string }>, unknown, unknown]
  return { ...plan, applied: true, updated: out[0].length }
}
