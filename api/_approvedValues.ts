/**
 * Approved values — the one source reports cite (contract in README §Collection).
 *
 * Every approval of a question_assignment writes one immutable row in
 * `assignment_approvals` with a content hash. Reopening an approved item
 * supersedes that row; the next approval writes a new one. A cited
 * `approvalId` is therefore stale exactly when `current === false`.
 *
 * All reads are tenant-scoped by `orgId` (the caller's `token.org`); a foreign
 * id behaves like a missing one.
 */
import { createHash } from 'node:crypto'
import type { Sql } from './_db.js'

export interface ApprovedValue {
  approvalId: string
  assignmentId: string
  questionId: string
  frameworkId: string
  griCode: string
  lineItem: string
  lineItemZh: string | null
  entityId: string
  periodId: string
  responseType: string
  value: number | null
  /** Exact decimal text of `value` (trailing zeros trimmed) — what the hash covers. */
  valueText: string | null
  unit: string | null
  narrativeBody: string | null
  evidenceIds: string[]
  approvedBy: string | null
  approvedByName: string | null
  approvedAt: string
  contentHash: string
  current: boolean
  supersededAt: string | null
  supersededReason: string | null
}

export interface ApprovalHashInput {
  assignmentId: string
  questionId: string | null
  entityId: string | null
  periodId: string | null
  /** Decimal text as returned in `valueText` (or null). */
  valueText: string | null
  unit: string | null
  narrativeBody: string | null
  evidenceIds: readonly string[]
}

const field = (x: string | null): string => (x === null ? '-;' : `${Buffer.byteLength(x, 'utf8')}:${x};`)

/**
 * Pure mirror of the SQL function `nexus_approval_hash` (migration 0201).
 * Recompute it to verify a citation: equal hash ⇔ same figures.
 */
export function computeApprovalHash(v: ApprovalHashInput): string {
  const evidence = [...v.evidenceIds].sort().join(',') // JS sort = code-unit order = COLLATE "C" for ids
  const canonical = 'nexus.approval.v1'
    + field(v.assignmentId) + field(v.questionId) + field(v.entityId) + field(v.periodId)
    + field(v.valueText) + field(v.unit) + field(v.narrativeBody) + field(evidence)
  return 'sha256:' + createHash('sha256').update(canonical, 'utf8').digest('hex')
}

interface Row {
  id: string; assignment_id: string; questionnaire_item_id: string; framework_id: string; gri_code: string
  line_item: string; line_item_zh: string | null; entity_id: string; period_id: string; response_type: string | null
  value_text: string | null; unit: string | null; narrative_body: string | null; evidence_ids: unknown
  approved_by: string | null; approved_by_name: string | null; approved_at: string | Date; content_hash: string
  superseded_at: string | Date | null; superseded_reason: string | null
}

const iso = (d: string | Date | null): string | null => (d === null ? null : new Date(d).toISOString())

function toApproved(r: Row): ApprovedValue {
  const ev = Array.isArray(r.evidence_ids) ? (r.evidence_ids as unknown[]).map(String) : []
  return {
    approvalId: r.id,
    assignmentId: r.assignment_id,
    questionId: r.questionnaire_item_id,
    frameworkId: r.framework_id,
    griCode: r.gri_code,
    lineItem: r.line_item,
    lineItemZh: r.line_item_zh ?? null,
    entityId: r.entity_id,
    periodId: r.period_id,
    responseType: r.response_type ?? 'numeric',
    value: r.value_text === null ? null : Number(r.value_text),
    valueText: r.value_text,
    unit: r.unit,
    narrativeBody: r.narrative_body,
    evidenceIds: [...ev].sort(),
    approvedBy: r.approved_by,
    approvedByName: r.approved_by_name,
    approvedAt: iso(r.approved_at)!,
    contentHash: r.content_hash,
    current: r.superseded_at === null,
    supersededAt: iso(r.superseded_at),
    supersededReason: r.superseded_reason,
  }
}

const SELECT = `
  SELECT ap.id, ap.assignment_id, ap.questionnaire_item_id, ap.framework_id, ap.gri_code, ap.line_item,
         (SELECT to_jsonb(qi) ->> 'line_item_zh' FROM questionnaire_item qi WHERE qi.id = ap.questionnaire_item_id) AS line_item_zh,
         ap.entity_id, ap.period_id, ap.response_type,
         trim_scale(ap.value)::text AS value_text, ap.unit, ap.narrative_body, ap.evidence_ids,
         ap.approved_by, u.name AS approved_by_name, ap.approved_at, ap.content_hash,
         ap.superseded_at, ap.superseded_reason
    FROM assignment_approvals ap
    LEFT JOIN users u ON u.id = ap.approved_by`

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const isId = (x: unknown): x is string => typeof x === 'string' && UUID_RE.test(x)

export interface ApprovedKey {
  periodId: string
  entityId: string
  questionId?: string
  frameworkId?: string
  griCode?: string
  lineItem?: string
}

/** Current approved value for one metric/disclosure × entity × period, or null. */
export async function getApprovedValue(sql: Sql, orgId: string, key: ApprovedKey): Promise<ApprovedValue | null> {
  if (!isId(key.periodId) || !isId(key.entityId)) return null
  if (key.questionId !== undefined && !isId(key.questionId)) return null
  if (!key.questionId && !(key.frameworkId && key.griCode)) return null
  const rows = await sql.query(`${SELECT}
    WHERE ap.org_id = $1 AND ap.superseded_at IS NULL
      AND ap.period_id = $2 AND ap.entity_id = $3
      AND ($4::uuid IS NULL OR ap.questionnaire_item_id = $4::uuid)
      AND ($5::text IS NULL OR ap.framework_id = $5)
      AND ($6::text IS NULL OR ap.gri_code = $6)
      AND ($7::text IS NULL OR ap.line_item = $7)
    ORDER BY ap.approved_at DESC
    LIMIT 1`,
  [orgId, key.periodId, key.entityId, key.questionId ?? null, key.frameworkId ?? null, key.griCode ?? null, key.lineItem ?? null]) as Row[]
  return rows[0] ? toApproved(rows[0]) : null
}

export interface ApprovedFilter {
  periodId: string
  entityIds?: string[]
  frameworkId?: string
  griCodes?: string[]
  questionIds?: string[]
}

/** All CURRENT approved values in a period (ordered by code, line item, entity). */
export async function listApprovedValues(sql: Sql, orgId: string, f: ApprovedFilter): Promise<ApprovedValue[]> {
  if (!isId(f.periodId)) return []
  const entityIds = f.entityIds?.filter(isId) ?? null
  const questionIds = f.questionIds?.filter(isId) ?? null
  const rows = await sql.query(`${SELECT}
    WHERE ap.org_id = $1 AND ap.superseded_at IS NULL AND ap.period_id = $2
      AND ($3::uuid[] IS NULL OR ap.entity_id = ANY($3::uuid[]))
      AND ($4::text IS NULL OR ap.framework_id = $4)
      AND ($5::text[] IS NULL OR ap.gri_code = ANY($5::text[]))
      AND ($6::uuid[] IS NULL OR ap.questionnaire_item_id = ANY($6::uuid[]))
    ORDER BY ap.gri_code, ap.line_item, ap.entity_id`,
  [orgId, f.periodId, entityIds, f.frameworkId ?? null, f.griCodes ?? null, questionIds]) as Row[]
  return rows.map(toApproved)
}

/** A cited approval (current or superseded), or null when not in this org. */
export async function getApproval(sql: Sql, orgId: string, approvalId: string): Promise<ApprovedValue | null> {
  if (!isId(approvalId)) return null
  const rows = await sql.query(`${SELECT} WHERE ap.org_id = $1 AND ap.id = $2`, [orgId, approvalId]) as Row[]
  return rows[0] ? toApproved(rows[0]) : null
}

/** History of approvals for one assignment, newest first. */
export async function listApprovalsForAssignment(sql: Sql, orgId: string, assignmentId: string): Promise<ApprovedValue[]> {
  if (!isId(assignmentId)) return []
  const rows = await sql.query(`${SELECT} WHERE ap.org_id = $1 AND ap.assignment_id = $2 ORDER BY ap.approved_at DESC`, [orgId, assignmentId]) as Row[]
  return rows.map(toApproved)
}

/**
 * Idempotent backfill: one approval row for every approved assignment that has
 * no current one (rows approved before migration 0201, demo seeds). Returns
 * the number of rows written.
 */
export async function backfillApprovals(sql: Sql, orgId?: string): Promise<number> {
  const rows = await sql.query(`
    INSERT INTO assignment_approvals
      (org_id, assignment_id, questionnaire_item_id, framework_id, gri_code, line_item, entity_id, period_id,
       response_type, value, unit, narrative_body, evidence_ids, content_hash, approved_by, approved_at, source)
    SELECT qa.org_id, qa.id, qa.questionnaire_item_id, qa.framework_id, qa.gri_code, qa.line_item, qa.entity_id, qa.period_id,
           qa.response_type, qa.value, qa.unit, qa.narrative_body, COALESCE(qa.evidence_ids, '[]'::jsonb),
           nexus_approval_hash(qa.id, qa.questionnaire_item_id, qa.entity_id, qa.period_id,
                               qa.value, qa.unit, qa.narrative_body, qa.evidence_ids),
           qa.approved_by, COALESCE(qa.approved_at, qa.last_updated, now()), 'backfill'
      FROM question_assignments qa
     WHERE qa.status = 'approved' AND qa.org_id IS NOT NULL
       AND ($1::uuid IS NULL OR qa.org_id = $1::uuid)
       AND NOT EXISTS (SELECT 1 FROM assignment_approvals ap WHERE ap.assignment_id = qa.id AND ap.superseded_at IS NULL)
    RETURNING id`, [orgId ?? null]) as Array<{ id: string }>
  return rows.length
}
