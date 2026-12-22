/**
 * What a report may cite — the adapter between the report lifecycle and the
 * collection workflow.
 *
 * A report cites approved disclosure values through the approved-value
 * contract (`server/collection/approvedValues.ts`, E2): every approval is an immutable
 * `assignment_approvals` row with a content hash, superseded when the value is
 * reopened. A citation pins `approvalId` + `contentHash`; it is current while
 * the assignment's current approval still has that hash.
 *
 * Scope: values of this organisation whose reporting period falls in the
 * report's year (any framework), so a 2026 SSE report can cite the 2026 GRI
 * Scope 2 figure that was collected once. Numeric items only in v1.
 */
import type { Sql } from '../platform/db.js'
import { listApprovedValues, type ApprovedValue } from '../collection/approvedValues.js'
import { toDecimalString } from '../../shared/reports/format.js'

export interface CitableApproval {
  approvalId: string
  contentHash: string
  valueText: string | null
  unit: string | null
  approvedAt: string
  approvedBy: string | null
  approvedByName: string | null
}

export interface CitableSource {
  assignmentId: string
  periodId: string
  frameworkId: string
  code: string
  lineItem: string
  lineItemZh: string | null
  entityId: string | null
  entityName: string | null
  status: string
  unit: string | null
  /** Live value on the assignment (may be unapproved). */
  value: string | null
  approval: CitableApproval | null
}

/** Periods of the org in the given year (the report's citation scope). */
export async function periodsOfYear(sql: Sql, orgId: string, year: number): Promise<string[]> {
  const rows = (await sql`SELECT id FROM reporting_periods WHERE org_id = ${orgId} AND year = ${year}`) as Array<{
    id: string
  }>
  return rows.map((r) => r.id)
}

function approvalOf(a: ApprovedValue | undefined): CitableApproval | null {
  if (!a || !a.current) return null
  return {
    approvalId: a.approvalId,
    contentHash: a.contentHash,
    valueText: toDecimalString(a.valueText),
    unit: a.unit,
    approvedAt: a.approvedAt,
    approvedBy: a.approvedBy,
    approvedByName: a.approvedByName,
  }
}

/**
 * Numeric assignments in scope with their current approval (if any).
 * `assignmentIds` narrows the lookup (status checks for existing citations).
 */
export async function loadSources(
  sql: Sql,
  orgId: string,
  periodIds: string[],
  assignmentIds?: string[],
): Promise<Map<string, CitableSource>> {
  const out = new Map<string, CitableSource>()
  if (periodIds.length === 0) return out
  if (assignmentIds && assignmentIds.length === 0) return out
  const rows = (await sql`
    SELECT qa.id, qa.period_id, qa.framework_id, qa.gri_code, qa.line_item,
           (SELECT to_jsonb(qi) ->> 'line_item_zh' FROM questionnaire_item qi WHERE qi.id = qa.questionnaire_item_id) AS line_item_zh,
           qa.entity_id, e.name AS entity_name, qa.status, qa.unit, trim_scale(qa.value)::text AS value_text
    FROM question_assignments qa
    LEFT JOIN org_entities e ON e.id = qa.entity_id AND e.org_id = qa.org_id
    WHERE qa.org_id = ${orgId}
      AND qa.period_id = ANY(${periodIds}::uuid[])
      AND COALESCE(qa.response_type, 'numeric') NOT IN ('narrative', 'file')
      AND (${assignmentIds ?? null}::uuid[] IS NULL OR qa.id = ANY(${assignmentIds ?? null}::uuid[]))
    ORDER BY qa.gri_code, qa.line_item, e.name
  `) as Array<{
    id: string
    period_id: string
    framework_id: string
    gri_code: string
    line_item: string
    line_item_zh: string | null
    entity_id: string | null
    entity_name: string | null
    status: string
    unit: string | null
    value_text: string | null
  }>
  if (rows.length === 0) return out
  const approvals = new Map<string, ApprovedValue>()
  const wantedPeriods = [...new Set(rows.map((r) => r.period_id))]
  for (const periodId of wantedPeriods) {
    for (const a of await listApprovedValues(sql, orgId, { periodId })) approvals.set(a.assignmentId, a)
  }
  for (const r of rows) {
    out.set(r.id, {
      assignmentId: r.id,
      periodId: r.period_id,
      frameworkId: r.framework_id,
      code: r.gri_code,
      lineItem: r.line_item,
      lineItemZh: r.line_item_zh,
      entityId: r.entity_id,
      entityName: r.entity_name,
      status: r.status,
      unit: r.unit,
      value: toDecimalString(r.value_text),
      approval: approvalOf(approvals.get(r.id)),
    })
  }
  return out
}

/** Label a citation carries into the report: the disclosure line item (+ entity), in the report language. */
export function citationLabel(src: CitableSource, language: 'zh' | 'en'): string {
  const item = language === 'zh' ? src.lineItemZh || src.lineItem : src.lineItem
  if (!src.entityName) return item
  return language === 'zh' ? `${item}（${src.entityName}）` : `${item} (${src.entityName})`
}
