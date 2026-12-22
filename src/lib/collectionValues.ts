/**
 * "Current value per disclosure" for read-only surfaces (workflow readiness,
 * auditor view, report preview) — built from the ONE pipeline: assignments
 * and their approvals. Never from data_value.
 *
 * Across entities a disclosure takes its least-advanced status (it is only
 * approved when every entity's figure is), and its value is the sum of the
 * entity figures when every entity has one. Equity-share consolidation and
 * intensity metrics are the report generator's job; this is a progress view.
 */
import type { QuestionAssignment } from './api/assignments'
import type { ApprovedValue } from './api/collection'

export interface CurrentValue {
  /** Assignment id (or approval id for approved views). */
  id: string
  questionnaire_item_id: string
  value: number | null
  unit: string | null
  /** spdTemplate vocabulary: not_started | draft | submitted | reviewed | approved | rejected | published. */
  status: string
  /** Approval content hash when approved. */
  value_hash: string | null
  submitted_at?: string | null
  reviewed_at?: string | null
  line_item?: string
  line_item_zh?: string | null
  gri_code?: string
  section?: string
}

const RANK: Record<QuestionAssignment['status'], number> = {
  not_started: 0,
  rejected: 1,
  in_progress: 1,
  submitted: 2,
  reviewed: 3,
  approved: 4,
}
const TEMPLATE_STATUS: Record<QuestionAssignment['status'], string> = {
  not_started: 'not_started',
  rejected: 'draft',
  in_progress: 'draft',
  submitted: 'submitted',
  reviewed: 'reviewed',
  approved: 'approved',
}

function sumOrNull(values: Array<number | null | undefined>): number | null {
  if (values.length === 0 || values.some((v) => v == null)) return null
  return values.reduce<number>((s, v) => s + (v as number), 0)
}

/** One CurrentValue per questionnaire item from the assignments the caller can see. */
export function currentFromAssignments(assignments: QuestionAssignment[]): Map<string, CurrentValue> {
  const byQ = new Map<string, QuestionAssignment[]>()
  for (const a of assignments) byQ.set(a.questionId, [...(byQ.get(a.questionId) ?? []), a])
  const out = new Map<string, CurrentValue>()
  for (const [q, list] of byQ) {
    const least = list.reduce((m, a) => (RANK[a.status] < RANK[m.status] ? a : m), list[0])
    const allApproved = list.every((a) => a.status === 'approved')
    out.set(q, {
      id: least.id,
      questionnaire_item_id: q,
      value: sumOrNull(list.map((a) => a.value)),
      unit: least.unit ?? null,
      status: TEMPLATE_STATUS[least.status],
      value_hash: allApproved && list.length === 1 ? (list[0].approvalHash ?? null) : null,
      submitted_at: least.submitted_at ?? null,
      reviewed_at: least.reviewed_at ?? null,
      line_item: least.line_item,
      line_item_zh: least.line_item_zh ?? null,
      gri_code: least.gri_code,
    })
  }
  return out
}

/** One CurrentValue per questionnaire item from current approvals, with the approvals behind it. */
export function currentFromApproved(
  approved: ApprovedValue[],
): Map<string, CurrentValue & { approvals: ApprovedValue[] }> {
  const byQ = new Map<string, ApprovedValue[]>()
  for (const a of approved) if (a.current) byQ.set(a.questionId, [...(byQ.get(a.questionId) ?? []), a])
  const out = new Map<string, CurrentValue & { approvals: ApprovedValue[] }>()
  for (const [q, list] of byQ) {
    out.set(q, {
      id: list[0].approvalId,
      questionnaire_item_id: q,
      value: sumOrNull(list.map((a) => a.value)),
      unit: list[0].unit,
      status: 'approved',
      value_hash: list.length === 1 ? list[0].contentHash : null,
      line_item: list[0].lineItem,
      line_item_zh: list[0].lineItemZh,
      gri_code: list[0].griCode,
      approvals: list,
    })
  }
  return out
}

/** The open (active, else setup) period for a framework — the one collection runs in. */
export function activePeriodId(
  periods: Array<{ id: string; framework_id: string; status: string; year: number }>,
  frameworkId: string,
): string | null {
  const own = periods.filter((p) => p.framework_id === frameworkId).sort((a, b) => b.year - a.year)
  return (own.find((p) => p.status === 'active') ?? own.find((p) => p.status === 'setup') ?? own[0])?.id ?? null
}
