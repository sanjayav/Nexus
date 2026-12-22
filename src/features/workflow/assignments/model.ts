/**
 * Assignment manager — pure model: statuses, filters, grouping and the KPI
 * summary. No React, no I/O (unit-testable).
 */
import type { NexusQuestionnaireItem } from '../../../lib/api/collection'
import type { QuestionAssignment } from '../../../lib/api/assignments'
import type { OrgEntity } from '../../../lib/api/org'
import { itemLabel } from '../../../lib/itemLabel'
import type { RaciValue } from '../components/RaciFields'

export type AssignmentStatus = QuestionAssignment['status']
export type StatusFilter = AssignmentStatus | 'all' | 'overdue'
export type ViewMode = 'list' | 'kanban' | 'tree' | 'network'

export const STATUSES: AssignmentStatus[] = [
  'not_started',
  'in_progress',
  'submitted',
  'reviewed',
  'approved',
  'rejected',
]
export const VIEW_MODES: ViewMode[] = ['list', 'kanban', 'tree', 'network']

export interface AssignmentFilters {
  query: string
  status: StatusFilter
  entity: string
}

/** No named reviewer or approver, no department. */
export const EMPTY_RACI: RaciValue = { reviewerId: null, approverId: null, department: '' }

export const NO_FILTERS: AssignmentFilters = { query: '', status: 'all', entity: 'all' }

const DAY = 86_400_000

/** Past its deadline and not yet through submission. The server's flag wins when present. */
export function isOverdue(a: QuestionAssignment, now = Date.now()): boolean {
  if (typeof a.is_overdue === 'boolean') return a.is_overdue
  if (!a.due_date || a.status === 'approved' || a.status === 'reviewed' || a.status === 'submitted') return false
  return new Date(`${a.due_date}T23:59:59`).getTime() < now
}

/** Whole days an overdue item is late (0 when not overdue). */
export function daysLate(a: QuestionAssignment, now = Date.now()): number {
  if (!a.due_date || !isOverdue(a, now)) return 0
  return Math.max(1, Math.floor((now - new Date(`${a.due_date}T23:59:59`).getTime()) / DAY) + 1)
}

/** Open = still with the contributor (not started, drafting or returned). */
export const isOpen = (s: AssignmentStatus) => s === 'not_started' || s === 'in_progress' || s === 'rejected'
export const isInReview = (s: AssignmentStatus) => s === 'submitted' || s === 'reviewed'

/** A disclosure's identity across the questionnaire's per-entity rows. */
export const disclosureKey = (x: { gri_code: string; line_item: string }) => `${x.gri_code}|${x.line_item}`

/**
 * The questionnaire keeps one row per (year × entity × breakdown), so the raw
 * list repeats each disclosure. Pickers and coverage work on unique ones.
 */
export function uniqueDisclosures(questions: NexusQuestionnaireItem[]): NexusQuestionnaireItem[] {
  const seen = new Set<string>()
  return questions.filter((q) => {
    const k = disclosureKey(q)
    if (seen.has(k)) return false
    seen.add(k)
    return true
  })
}

export interface AssignmentSummary {
  total: number
  approved: number
  inReview: number
  open: number
  overdue: number
  /** Longest delay among overdue items, in days. */
  maxDaysLate: number
  /** Distinct people holding at least one assignment. */
  assignees: number
  /** Unique disclosures in the framework; null while the questionnaire is unavailable. */
  disclosures: number | null
  /** Disclosures nobody has been given yet; null while the questionnaire is unavailable. */
  unassigned: number | null
  /** Approved share, 0–100. */
  approvedPct: number
}

export function summarize(
  assignments: QuestionAssignment[],
  questions: NexusQuestionnaireItem[] | null,
  now = Date.now(),
): AssignmentSummary {
  let approved = 0,
    inReview = 0,
    open = 0,
    overdue = 0,
    maxDaysLate = 0
  const people = new Set<string>()
  for (const a of assignments) {
    if (a.status === 'approved') approved++
    else if (isInReview(a.status)) inReview++
    else if (isOpen(a.status)) open++
    if (isOverdue(a, now)) {
      overdue++
      maxDaysLate = Math.max(maxDaysLate, daysLate(a, now))
    }
    people.add((a.assigneeId ?? a.assigneeEmail).toLowerCase())
  }
  let disclosures: number | null = null
  let unassigned: number | null = null
  if (questions) {
    const unique = uniqueDisclosures(questions)
    const covered = new Set(assignments.map(disclosureKey))
    disclosures = unique.length
    unassigned = unique.filter((q) => !covered.has(disclosureKey(q))).length
  }
  const total = assignments.length
  return {
    total,
    approved,
    inReview,
    open,
    overdue,
    maxDaysLate,
    assignees: people.size,
    disclosures,
    unassigned,
    approvedPct: total === 0 ? 0 : Math.round((approved / total) * 100),
  }
}

export function filterAssignments(
  rows: QuestionAssignment[],
  { query, status, entity }: AssignmentFilters,
  language: string,
  now = Date.now(),
): QuestionAssignment[] {
  const q = query.trim().toLowerCase()
  return rows.filter((a) => {
    if (status === 'overdue') {
      if (!isOverdue(a, now)) return false
    } else if (status !== 'all' && a.status !== status) return false
    if (entity !== 'all' && a.entityId !== entity) return false
    if (!q) return true
    return (
      a.gri_code.toLowerCase().includes(q) ||
      a.line_item.toLowerCase().includes(q) ||
      itemLabel(a, language).toLowerCase().includes(q) ||
      a.assigneeName.toLowerCase().includes(q) ||
      a.assigneeEmail.toLowerCase().includes(q)
    )
  })
}

export interface EntityGroup {
  id: string
  name: string
  rows: QuestionAssignment[]
  approved: number
}

/** Rows grouped by entity, groups in name order (locale-aware). */
export function groupByEntity(
  rows: QuestionAssignment[],
  entityById: Map<string, OrgEntity>,
  language: string,
): EntityGroup[] {
  const m = new Map<string, QuestionAssignment[]>()
  for (const a of rows) {
    const list = m.get(a.entityId) ?? []
    list.push(a)
    m.set(a.entityId, list)
  }
  return [...m.entries()]
    .map(([id, list]) => ({
      id,
      name: entityById.get(id)?.name ?? '—',
      rows: list,
      approved: list.filter((r) => r.status === 'approved').length,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, language))
}

/** Entities that collect data (plants and offices) — the entity filter's options. */
export const isCollectingEntity = (e: OrgEntity) => e.type === 'plant' || e.type === 'office'

/** Entities an assignment can be routed to. */
export const isAssignableEntity = (e: OrgEntity) => e.type === 'plant' || e.type === 'office' || e.type === 'subsidiary'

/** Status counts for one subtree (tree and network views). */
export function bucketOf(rows: QuestionAssignment[]) {
  return {
    total: rows.length,
    approved: rows.filter((a) => a.status === 'approved').length,
    inReview: rows.filter((a) => isInReview(a.status)).length,
    open: rows.filter((a) => a.status === 'not_started' || a.status === 'in_progress').length,
    rejected: rows.filter((a) => a.status === 'rejected').length,
  }
}
export type StatusBucket = ReturnType<typeof bucketOf>
