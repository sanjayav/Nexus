/**
 * Demo collection routing (M6) for the default demo workspace — the CN org
 * sets its own in cn-lvyuan.ts.
 *
 *   · an active FY2026 GRI period with a data cut-off (数据截止日), and every
 *     period-less demo assignment linked to it (so approved values are cited
 *     per period like a real tenant);
 *   · a named reviewer per entity subtree (the subsidiary lead reviews the
 *     plants under Demo Chemicals Thailand) and the group sustainability
 *     officer as approver, never the assignee (four-eyes);
 *   · 归口部门 by topic;
 *   · one approval record for every approved item (content-hashed).
 *
 * Idempotent. Demo data — run by `npm run db:seed:demo` (never in production).
 */
import type { Sql } from '../../../server/platform/db.js'
import { backfillApprovals } from '../../../server/collection/approvedValues.js'
import { syncPeriodReportingYear } from '../../../server/collection/periodYear.js'

const ORG = '00000000-0000-0000-0000-000000000001'
const SUB_CTH = '00000000-0000-0000-0000-00000000e020'
const ADMIN = '00000000-0000-0000-0000-000000000100'
const TL = '00000000-0000-0000-0000-000000000101'
const SO = '00000000-0000-0000-0000-000000000103'

export async function seedCollectionRouting(sql: Sql): Promise<{ linked: number; routed: number; approvals: number }> {
  await sql`
    INSERT INTO reporting_periods (org_id, framework_id, year, label, status, start_date, end_date, submission_deadline, data_cutoff, notes)
    VALUES (${ORG}, 'gri', 2026, 'FY2026', 'active', '2026-01-01', '2026-12-31', '2027-04-30', '2027-01-31',
            'Data cut-off 31 Jan; report with the annual report by 30 Apr.')
    ON CONFLICT (org_id, framework_id, year) DO UPDATE SET data_cutoff = COALESCE(reporting_periods.data_cutoff, EXCLUDED.data_cutoff)
  `
  const period =
    (await sql`SELECT id FROM reporting_periods WHERE org_id = ${ORG} AND framework_id = 'gri' AND year = 2026`) as Array<{
      id: string
    }>
  const periodId = period[0]?.id
  if (periodId) await syncPeriodReportingYear(sql, ORG, periodId, { create: true })

  const linked = (await sql`
    UPDATE question_assignments SET period_id = ${periodId ?? null}
     WHERE org_id = ${ORG} AND framework_id = 'gri' AND period_id IS NULL
    RETURNING id
  `) as Array<{ id: string }>

  // Plants under Demo Chemicals Thailand → Tom (subsidiary lead) reviews; Priya (GSO) approves.
  const routed = (await sql`
    WITH RECURSIVE sub AS (
      SELECT id FROM org_entities WHERE id = ${SUB_CTH} AND org_id = ${ORG}
      UNION ALL SELECT e.id FROM org_entities e JOIN sub s ON e.parent_id = s.id
    )
    UPDATE question_assignments qa SET
      reviewer_user_id = CASE WHEN qa.entity_id IN (SELECT id FROM sub) AND qa.assignee_user_id IS DISTINCT FROM ${TL}::uuid
                              THEN ${TL}::uuid ELSE qa.reviewer_user_id END,
      approver_user_id = CASE WHEN qa.assignee_user_id IS DISTINCT FROM ${SO}::uuid THEN ${SO}::uuid ELSE ${ADMIN}::uuid END,
      owning_department = COALESCE(qa.owning_department, CASE
        WHEN qa.gri_code ~ '^30[2-6]' THEN 'EHS'
        WHEN qa.gri_code ~ '^40[3-5]' THEN 'Human Resources'
        WHEN qa.gri_code ~ '^2-' THEN 'Corporate Secretariat'
        ELSE 'Sustainability Office' END),
      submitted_by = CASE WHEN qa.status IN ('submitted', 'reviewed', 'approved') THEN COALESCE(qa.submitted_by, qa.assignee_user_id) ELSE qa.submitted_by END,
      approved_by = CASE WHEN qa.status = 'approved' THEN COALESCE(qa.approved_by, ${SO}::uuid) ELSE qa.approved_by END
     WHERE qa.org_id = ${ORG} AND qa.approver_user_id IS NULL
    RETURNING qa.id
  `) as Array<{ id: string }>

  const approvals = await backfillApprovals(sql)
  return { linked: linked.length, routed: routed.length, approvals }
}
