/**
 * Disclosure-assignment state machine with segregation of duties (four-eyes).
 *
 * Pure: the API (`api/org.ts` update-assignment) calls `decideTransition` with
 * the stored row and the caller; the SPA may call it to decide which buttons to
 * show. The server is the authority.
 *
 *   assignee   not_started|in_progress|rejected → in_progress → submitted
 *              submitted → in_progress  (withdraw, only before any decision)
 *   reviewer   submitted → reviewed | rejected          needs workflow.review
 *   approver   submitted|reviewed → approved | rejected  needs workflow.approve
 *   approver   reviewed → submitted (return to reviewer, note required)
 *   approver   approved → in_progress (reopen, reason required)
 *   reject     always needs a note
 *   undo       the actor of the last decision may restore its prior state
 *              within UNDO_WINDOW_MS (WorkflowQueue's Undo toast)
 *
 * Four-eyes: the person who prepared or submitted the figures can never
 * review or approve them (`sod_violation`).
 *
 * Routing (M5/M6): when an item names a reviewer / approver, only that person
 * takes the step (`not_assigned`); otherwise the actor's entity scope must
 * cover the item (`out_of_scope`). A named reviewer also means the review
 * step cannot be skipped (approve straight from submitted is refused).
 */

export const ASSIGNMENT_STATUSES = [
  'not_started',
  'in_progress',
  'submitted',
  'reviewed',
  'approved',
  'rejected',
] as const
export type AssignmentStatus = (typeof ASSIGNMENT_STATUSES)[number]

export const UNDO_WINDOW_MS = 10 * 60 * 1000

/** Fields that only the preparer may change, and only while the item is editable. */
export const DATA_FIELDS = [
  'value',
  'unit',
  'narrative_body',
  'evidence_ids',
  'used_mode',
  'entry_modes',
  'formula',
] as const

export const EDITABLE_STATUSES: readonly AssignmentStatus[] = ['not_started', 'in_progress', 'rejected']

export interface LastTransition {
  from: AssignmentStatus
  to: AssignmentStatus
  by: string
  at: string
}

export interface AssignmentFacts {
  status: AssignmentStatus
  assigneeUserId: string | null
  assigneeEmail: string | null
  /** Users who changed data fields (prepared_by) and who submitted (submitted_by). */
  preparedBy: string | null
  submittedBy: string | null
  lastTransition: LastTransition | null
  /** Named reviewer / approver for this item (RACI); null = anyone in scope. */
  reviewerUserId?: string | null
  approverUserId?: string | null
}

export interface Actor {
  userId: string
  email: string
  permissions: ReadonlySet<string> | readonly string[]
  /** Whether the item's entity is inside the actor's scope (default true). */
  inScope?: boolean
}

export type TransitionKind =
  'start' | 'submit' | 'withdraw' | 'review' | 'approve' | 'reject' | 'reopen' | 'undo' | 'noop'

export type Decision =
  | { ok: true; kind: TransitionKind }
  | {
      ok: false
      status: 403 | 409 | 422
      code:
        | 'illegal_transition'
        | 'forbidden'
        | 'sod_violation'
        | 'reason_required'
        | 'unknown_status'
        | 'not_assigned'
        | 'out_of_scope'
      message: string
    }

function has(perms: Actor['permissions'], key: string): boolean {
  return perms instanceof Set ? perms.has(key) : (perms as readonly string[]).includes(key)
}

export function isAssignee(a: AssignmentFacts, actor: Actor): boolean {
  if (a.assigneeUserId && a.assigneeUserId === actor.userId) return true
  return !!a.assigneeEmail && !!actor.email && a.assigneeEmail.toLowerCase() === actor.email.toLowerCase()
}

/** True when the actor prepared or submitted these figures (so must not sign them off). */
export function isPreparer(a: AssignmentFacts, actor: Actor): boolean {
  if (a.preparedBy && a.preparedBy === actor.userId) return true
  if (a.submittedBy && a.submittedBy === actor.userId) return true
  // Legacy rows carry no submitted_by: fall back to the assignee.
  if (!a.preparedBy && !a.submittedBy) return isAssignee(a, actor)
  return false
}

const fail = (status: 403 | 409 | 422, code: Exclude<Decision, { ok: true }>['code'], message: string): Decision => ({
  ok: false,
  status,
  code,
  message,
})

export type WorkflowStep = 'review' | 'approve'

/** Who may take a workflow step on this item: the named person, else anyone in scope. */
export function routingCheck(a: AssignmentFacts, actor: Actor, step: WorkflowStep): Decision | null {
  const named = step === 'review' ? a.reviewerUserId : a.approverUserId
  if (named) {
    if (named === actor.userId) return null
    return fail(
      403,
      'not_assigned',
      step === 'review'
        ? 'This item has a named reviewer; only they can review it'
        : 'This item has a named approver; only they can approve it',
    )
  }
  if (actor.inScope === false) return fail(403, 'out_of_scope', 'This item belongs to an entity outside your scope')
  return null
}

export function decideTransition(
  a: AssignmentFacts,
  to: string,
  actor: Actor,
  opts: { reason?: string | null; now?: number } = {},
): Decision {
  if (!(ASSIGNMENT_STATUSES as readonly string[]).includes(to)) {
    return fail(422, 'unknown_status', `Unknown status '${to}'`)
  }
  const next = to as AssignmentStatus
  const from = a.status
  if (next === from) return { ok: true, kind: 'noop' }
  const reason = (opts.reason ?? '').trim()
  const now = opts.now ?? Date.now()

  // Undo of the caller's own last decision (restores the exact prior state).
  const lt = a.lastTransition
  if (
    lt &&
    lt.to === from &&
    lt.from === next &&
    lt.by === actor.userId &&
    now - Date.parse(lt.at) <= UNDO_WINDOW_MS &&
    ['reviewed', 'approved', 'rejected'].includes(from)
  ) {
    return { ok: true, kind: 'undo' }
  }

  const assignee = isAssignee(a, actor)
  const canEnter = assignee && (has(actor.permissions, 'data.enter') || has(actor.permissions, 'data.upload'))

  switch (next) {
    case 'in_progress': {
      if (EDITABLE_STATUSES.includes(from)) {
        if (!canEnter) return fail(403, 'forbidden', 'Only the assignee can start work on this item')
        return { ok: true, kind: 'start' }
      }
      if (from === 'submitted') {
        if (!assignee) return fail(403, 'forbidden', 'Only the assignee can withdraw a submission')
        return { ok: true, kind: 'withdraw' }
      }
      if (from === 'approved') {
        if (!has(actor.permissions, 'workflow.approve'))
          return fail(403, 'forbidden', 'Reopening an approved item requires workflow.approve')
        if (actor.inScope === false)
          return fail(403, 'out_of_scope', 'This item belongs to an entity outside your scope')
        if (!reason) return fail(422, 'reason_required', 'A reason is required to reopen an approved item')
        return { ok: true, kind: 'reopen' }
      }
      return fail(409, 'illegal_transition', `Cannot move from '${from}' to '${next}'`)
    }
    case 'submitted': {
      if (from === 'reviewed') {
        // Approver sends a reviewed item back to the review queue.
        if (!has(actor.permissions, 'workflow.approve'))
          return fail(403, 'forbidden', 'Returning a reviewed item requires workflow.approve')
        if (isPreparer(a, actor))
          return fail(403, 'sod_violation', 'You prepared or submitted this item and cannot decide on it')
        const r = routingCheck(a, actor, 'approve')
        if (r) return r
        if (!reason) return fail(422, 'reason_required', 'A note is required when returning an item for review')
        return { ok: true, kind: 'reject' }
      }
      if (!EDITABLE_STATUSES.includes(from))
        return fail(409, 'illegal_transition', `Cannot submit an item that is '${from}'`)
      if (!canEnter) return fail(403, 'forbidden', 'Only the assignee can submit this item')
      return { ok: true, kind: 'submit' }
    }
    case 'reviewed': {
      if (from !== 'submitted')
        return fail(409, 'illegal_transition', `Only submitted items can be reviewed (is '${from}')`)
      if (!has(actor.permissions, 'workflow.review') && !has(actor.permissions, 'workflow.approve')) {
        return fail(403, 'forbidden', 'Reviewing requires workflow.review')
      }
      if (isPreparer(a, actor))
        return fail(403, 'sod_violation', 'You prepared or submitted this item and cannot review it')
      const r = routingCheck(a, actor, 'review')
      if (r) return r
      return { ok: true, kind: 'review' }
    }
    case 'approved': {
      if (from !== 'reviewed' && from !== 'submitted') {
        return fail(409, 'illegal_transition', `Only submitted or reviewed items can be approved (is '${from}')`)
      }
      if (!has(actor.permissions, 'workflow.approve'))
        return fail(403, 'forbidden', 'Approving requires workflow.approve')
      if (isPreparer(a, actor))
        return fail(403, 'sod_violation', 'You prepared or submitted this item and cannot approve it')
      if (from === 'submitted' && a.reviewerUserId && a.reviewerUserId !== a.approverUserId) {
        return fail(409, 'illegal_transition', 'This item has a named reviewer; it must be reviewed before approval')
      }
      const r = routingCheck(a, actor, 'approve')
      if (r) return r
      return { ok: true, kind: 'approve' }
    }
    case 'rejected': {
      if (from !== 'submitted' && from !== 'reviewed') {
        return fail(409, 'illegal_transition', `Only submitted or reviewed items can be rejected (is '${from}')`)
      }
      const needs = from === 'reviewed' ? 'workflow.approve' : null
      const allowed = needs
        ? has(actor.permissions, needs)
        : has(actor.permissions, 'workflow.review') || has(actor.permissions, 'workflow.approve')
      if (!allowed) return fail(403, 'forbidden', `Rejecting a ${from} item requires ${needs ?? 'workflow.review'}`)
      if (isPreparer(a, actor))
        return fail(403, 'sod_violation', 'You prepared or submitted this item and cannot reject it')
      const r = routingCheck(a, actor, from === 'reviewed' ? 'approve' : 'review')
      if (r) return r
      if (!reason) return fail(422, 'reason_required', 'A note is required when rejecting')
      return { ok: true, kind: 'reject' }
    }
    case 'not_started':
    default:
      return fail(409, 'illegal_transition', `Cannot move from '${from}' to '${next}'`)
  }
}

/** Whether the actor may change data fields on this item right now. */
export function canEditData(a: AssignmentFacts, actor: Actor): Decision {
  if (!EDITABLE_STATUSES.includes(a.status)) {
    return fail(
      409,
      'illegal_transition',
      `Assignment is '${a.status}'. Data fields are frozen; it must be rejected or reopened to edit.`,
    )
  }
  const assignee = isAssignee(a, actor)
  const enter = has(actor.permissions, 'data.enter') || has(actor.permissions, 'data.upload')
  if (assignee && enter) return { ok: true, kind: 'noop' }
  // Admins may correct data on an editable item; they then become the preparer
  // (prepared_by) and are excluded from reviewing/approving it.
  if (has(actor.permissions, 'admin.assignments') && enter) return { ok: true, kind: 'noop' }
  return fail(403, 'forbidden', 'Only the assignee can change the values of this item')
}
