import type { QuestionAssignment } from '../../../lib/api/assignments'

export type QueueKind = 'review' | 'approval'
export type AssignmentStatus = QuestionAssignment['status']
export type DecisionAction = 'pass' | 'return' | 'reject'

export interface DecisionPhase {
  id: string
  action: DecisionAction
  stage: 'busy' | 'sealed'
}

export interface KindMeta {
  title: string
  subtitle: string
  /** Status an item has while it waits in this queue. */
  inputStatus: AssignmentStatus
  /** Pass (A): review → reviewed, approval → approved. */
  passStatus: AssignmentStatus
  /** Return (R): review → back to the contributor; approval → back to the reviewer. */
  returnStatus: AssignmentStatus
  passLabel: string
  returnLabel: string
  /** Approval only: reject straight back to the contributor. */
  rejectLabel: string | null
  /** JourneyBar step. */
  stage: 'review' | 'approve'
  switchTo: '/workflow/review' | '/workflow/approval'
  switchLabel: string
}

/** Labels are i18n keys. */
export const KIND_META: Record<QueueKind, KindMeta> = {
  review: {
    title: 'workflowQueue.review.title',
    subtitle: 'workflowQueue.review.subtitle',
    inputStatus: 'submitted',
    passStatus: 'reviewed',
    returnStatus: 'rejected',
    passLabel: 'workflowQueue.review.pass',
    returnLabel: 'workflowQueue.review.reject',
    rejectLabel: null,
    stage: 'review',
    switchTo: '/workflow/approval',
    switchLabel: 'workflowQueue.switchToApproval',
  },
  approval: {
    title: 'workflowQueue.approval.title',
    subtitle: 'workflowQueue.approval.subtitle',
    inputStatus: 'reviewed',
    passStatus: 'approved',
    returnStatus: 'submitted',
    passLabel: 'workflowQueue.approval.pass',
    returnLabel: 'workflowQueue.approval.return',
    rejectLabel: 'workflowQueue.approval.reject',
    stage: 'approve',
    switchTo: '/workflow/review',
    switchLabel: 'workflowQueue.switchToReview',
  },
}

/** Delay between the seal finishing and the row leaving the queue. */
export const SEAL_HOLD_MS = 560

/** May the caller decide this item in this queue (server-computed: named RACI, entity scope, four-eyes)? */
export function canDecide(a: QuestionAssignment, kind: QueueKind): boolean {
  return kind === 'review' ? a.canReview === true : a.canApprove === true
}

/** When the item entered the current stage (ISO), for "waiting 3 d". */
export function enteredStageAt(a: QuestionAssignment, kind: QueueKind): string | null {
  return (kind === 'review' ? a.submitted_at : a.reviewed_at) ?? a.last_updated ?? null
}

/** Whole hours since `iso` (null when unknown). */
export function hoursSince(iso: string | null, now = Date.now()): number | null {
  if (!iso) return null
  const ms = now - Date.parse(iso)
  return Number.isFinite(ms) ? Math.max(0, Math.floor(ms / 3_600_000)) : null
}
