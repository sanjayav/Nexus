import type { QuestionAssignment } from '../api'

/** Statuses in which the contributor still owns the value. */
const OPEN: ReadonlySet<QuestionAssignment['status']> = new Set(['in_progress', 'not_started', 'rejected'])

/**
 * The assignment the entry page opens for a question: the one named in
 * `?assignment=`, else the caller's open one, else any of theirs for it.
 */
export function pickAssignment(
  mine: readonly QuestionAssignment[],
  questionId: string,
  assignmentParam: string | null,
): QuestionAssignment | null {
  const candidates = mine.filter((a) => a.questionId === questionId)
  return (
    candidates.find((a) => a.id === assignmentParam) ??
    candidates.find((a) => OPEN.has(a.status)) ??
    candidates.at(0) ??
    null
  )
}

/** `?mode=` → the entry mode to preselect. */
export function entryModeParam(raw: string | null): 'Manual' | 'Calculator' | null {
  return raw === 'Manual' || raw === 'Calculator' ? raw : null
}

/** How far an assignment is, for the outline's completion glyph. */
export type OutlineState = 'todo' | 'started' | 'returned' | 'submitted' | 'approved'

export function outlineState(status: QuestionAssignment['status']): OutlineState {
  switch (status) {
    case 'in_progress':
      return 'started'
    case 'rejected':
      return 'returned'
    case 'submitted':
    case 'reviewed':
      return 'submitted'
    case 'approved':
      return 'approved'
    default:
      return 'todo'
  }
}

/** Tasks handed on (submitted, reviewed or approved) out of all of the contributor's tasks. */
export function outlineProgress(assignments: readonly QuestionAssignment[]): { done: number; total: number } {
  const done = assignments.filter((a) => {
    const s = outlineState(a.status)
    return s === 'submitted' || s === 'approved'
  }).length
  return { done, total: assignments.length }
}

/** Outline order: by indicator code (numeric-aware), then by entity so siblings stay together. */
export function outlineOrder(assignments: readonly QuestionAssignment[]): QuestionAssignment[] {
  return [...assignments].sort(
    (a, b) =>
      a.gri_code.localeCompare(b.gri_code, undefined, { numeric: true }) || a.entityId.localeCompare(b.entityId),
  )
}
