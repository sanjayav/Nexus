/**
 * Report-output queries on the organisation's region database: the
 * framework enablement the regulatory calendar highlights, and what the
 * per-artefact iXBRL export reads. Every query is filtered on the
 * organisation passed in. Typed rows only; no request objects.
 */
import type { Sql } from '../platform/db.js'
import type { ReportContent } from './lifecycle.js'

/** Framework ids the organisation has turned on. */
export async function enabledFrameworkIds(sql: Sql, orgId: string): Promise<string[]> {
  const rows = (await sql`
    SELECT framework_id FROM org_framework_enablement WHERE org_id = ${orgId} AND enabled = true
  `) as Array<{ framework_id: string }>
  return rows.map((r) => r.framework_id)
}

export interface IxbrlArtifactRow {
  id: string
  org_id: string
  period_id: string
  framework_id: string
  verification_token: string
  report_version_id: string | null
  locale: string | null
  period_label: string | null
  period_year: number | null
  org_slug: string | null
}

/** A published artefact of the organisation with its period and the organisation slug. */
export async function ixbrlArtifact(
  sql: Sql,
  orgId: string,
  artifactId: string,
): Promise<IxbrlArtifactRow | undefined> {
  const rows = (await sql`
    SELECT ra.id, ra.org_id, ra.period_id, ra.framework_id, ra.verification_token, ra.report_version_id,
           COALESCE(to_jsonb(ra)->>'locale', ra.metadata->>'locale') AS locale,
           rp.label AS period_label, rp.year AS period_year,
           o.slug AS org_slug
    FROM report_artifacts ra
    LEFT JOIN reporting_periods rp ON rp.id = ra.period_id AND rp.org_id = ra.org_id
    LEFT JOIN organisations o ON o.id = ra.org_id
    WHERE ra.id = ${artifactId} AND ra.org_id = ${orgId}
  `) as IxbrlArtifactRow[]
  return rows.at(0)
}

/** The frozen content of a report version of the organisation. */
export async function versionSnapshot(sql: Sql, orgId: string, versionId: string): Promise<ReportContent | undefined> {
  const rows = (await sql`
    SELECT snapshot FROM report_versions WHERE id = ${versionId} AND org_id = ${orgId}
  `) as Array<{ snapshot: ReportContent }>
  return rows.at(0)?.snapshot
}

export interface ApprovedValueRow {
  questionnaire_item_id: string
  gri_code: string
  line_item: string
  unit: string | null
  value: number | null
  status: string
}

/** Approved assignment values of one framework (the iXBRL v1 fallback). */
export async function approvedFrameworkValues(
  sql: Sql,
  orgId: string,
  frameworkId: string,
): Promise<ApprovedValueRow[]> {
  return (await sql`
    SELECT qa.questionnaire_item_id, qa.gri_code, qa.line_item, qa.unit,
           qa.value::float AS value, qa.status
    FROM question_assignments qa
    WHERE qa.org_id = ${orgId}
      AND qa.framework_id = ${frameworkId}
      AND qa.status = 'approved'
  `) as ApprovedValueRow[]
}
