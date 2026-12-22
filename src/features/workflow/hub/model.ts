/**
 * The workflow hub model: where every assignment of the open reporting cycle
 * sits in the pipeline, the two queues waiting on people, and progress per
 * entity. Pure functions over the shared assignment and period lists, so the
 * page and its tests read the same numbers.
 */
import type { QuestionAssignment } from '../../../lib/api/assignments'
import type { NexusQuestionnaireItem } from '../../../lib/api/collection'
import type { ReportingPeriod } from '../../../lib/api/org'
import { activePeriodId } from '../../../lib/collectionValues'
import { isAssignmentOverdue } from '../../../lib/journey'

/** Pipeline order, left to right. "Returned" sits with the contributor, before submission. */
export const STAGES = ['not_started', 'in_progress', 'returned', 'submitted', 'reviewed', 'approved'] as const
export type HubStage = (typeof STAGES)[number]

/** Stage colours follow the status tokens StatusPill uses, so a stage reads the same everywhere. */
export const STAGE_COLOR: Record<HubStage, string> = {
  not_started: 'var(--chart-8)',
  in_progress: 'var(--status-warning)',
  returned: 'var(--status-danger)',
  submitted: 'color-mix(in srgb, var(--status-info) 55%, var(--bg-primary))',
  reviewed: 'var(--status-info)',
  approved: 'var(--status-success)',
}

export function stageOf(a: Pick<QuestionAssignment, 'status'>): HubStage {
  return a.status === 'rejected' ? 'returned' : a.status
}

export interface EntityProgress {
  entityId: string
  total: number
  approved: number
  /** Submitted or reviewed — with reviewers / approvers. */
  inReview: number
  returned: number
  overdue: number
}

export interface HubModel {
  frameworkIds: string[]
  /** Reporting year of the cycle (single framework only). */
  year: number | null
  assignments: QuestionAssignment[]
  total: number
  counts: Record<HubStage, number>
  approvedPct: number
  overdue: number
  /** Submitted, oldest first — waiting on a reviewer. */
  reviewQueue: QuestionAssignment[]
  /** Reviewed, oldest first — waiting on an approver. */
  approvalQueue: QuestionAssignment[]
  entities: EntityProgress[]
}

const byOldest = (key: 'submitted_at' | 'reviewed_at') => (a: QuestionAssignment, b: QuestionAssignment) =>
  (a[key] ?? a.last_updated ?? '').localeCompare(b[key] ?? b.last_updated ?? '')

/**
 * Build the hub for the given frameworks: each framework's open cycle
 * (activePeriodId); assignments without a period count toward it.
 */
export function buildHub(
  all: QuestionAssignment[],
  periods: ReportingPeriod[],
  frameworkIds: string[],
  now = Date.now(),
): HubModel {
  const cycle = new Map(frameworkIds.map((id) => [id, activePeriodId(periods, id)]))
  const assignments = all.filter((a) => {
    if (!cycle.has(a.framework_id)) return false
    const pid = cycle.get(a.framework_id)
    return !pid || !a.period_id || a.period_id === pid
  })

  const counts = Object.fromEntries(STAGES.map((s) => [s, 0])) as Record<HubStage, number>
  const perEntity = new Map<string, EntityProgress>()
  let overdue = 0
  for (const a of assignments) {
    const stage = stageOf(a)
    counts[stage]++
    const late = isAssignmentOverdue(a, now)
    if (late) overdue++
    const row = perEntity.get(a.entityId) ?? {
      entityId: a.entityId,
      total: 0,
      approved: 0,
      inReview: 0,
      returned: 0,
      overdue: 0,
    }
    row.total++
    if (stage === 'approved') row.approved++
    if (stage === 'submitted' || stage === 'reviewed') row.inReview++
    if (stage === 'returned') row.returned++
    if (late) row.overdue++
    perEntity.set(a.entityId, row)
  }

  const single = frameworkIds.length === 1 ? cycle.get(frameworkIds[0]) : null
  const total = assignments.length
  return {
    frameworkIds,
    year: single ? (periods.find((p) => p.id === single)?.year ?? null) : null,
    assignments,
    total,
    counts,
    approvedPct: total > 0 ? (counts.approved / total) * 100 : 0,
    overdue,
    reviewQueue: assignments.filter((a) => a.status === 'submitted').sort(byOldest('submitted_at')),
    approvalQueue: assignments.filter((a) => a.status === 'reviewed').sort(byOldest('reviewed_at')),
    // Least finished first: that is where a sustainability lead looks.
    entities: [...perEntity.values()].sort((a, b) => a.approved / a.total - b.approved / b.total || b.total - a.total),
  }
}

/** Group-scope questionnaire items no one has been assigned in this cycle. */
export function unassignedCount(
  items: NexusQuestionnaireItem[],
  assignments: QuestionAssignment[],
): { unassigned: number; required: number } {
  const assigned = new Set(assignments.map((a) => a.questionId))
  const required = items.filter((i) => i.reporting_scope === 'group')
  return { unassigned: required.filter((i) => !assigned.has(i.id)).length, required: required.length }
}
