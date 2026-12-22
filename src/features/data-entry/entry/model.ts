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
