/**
 * Server-side disclosure workflow (shared/workflow/assignmentFsm.ts):
 * legal transitions, required notes, and four-eyes (preparer ≠ reviewer/approver).
 */
import { describe, it, expect } from 'vitest'
import {
  decideTransition,
  canEditData,
  UNDO_WINDOW_MS,
  type AssignmentFacts,
  type Actor,
} from '../../../shared/workflow/assignmentFsm'
import { SYSTEM_ROLES } from '../../../shared/access'

const perms = (slug: keyof typeof SYSTEM_ROLES) => new Set<string>(SYSTEM_ROLES[slug].permissions)
const maya: Actor = { userId: 'u-maya', email: 'maya@x.test', permissions: perms('data_contributor') }
const tl: Actor = { userId: 'u-tl', email: 'tl@x.test', permissions: perms('subsidiary_lead') }
const so: Actor = { userId: 'u-so', email: 'so@x.test', permissions: perms('group_sustainability_officer') }
const admin: Actor = { userId: 'u-admin', email: 'admin@x.test', permissions: perms('platform_admin') }
const auditor: Actor = { userId: 'u-aud', email: 'aud@x.test', permissions: perms('auditor') }

function item(status: AssignmentFacts['status'], over: Partial<AssignmentFacts> = {}): AssignmentFacts {
  return {
    status,
    assigneeUserId: 'u-maya',
    assigneeEmail: 'maya@x.test',
    preparedBy: 'u-maya',
    submittedBy: status === 'submitted' || status === 'reviewed' ? 'u-maya' : null,
    lastTransition: null,
    ...over,
  }
}

describe('assignee path', () => {
  it('assignee starts and submits', () => {
    expect(decideTransition(item('not_started'), 'in_progress', maya)).toMatchObject({ ok: true, kind: 'start' })
    expect(decideTransition(item('in_progress'), 'submitted', maya)).toMatchObject({ ok: true, kind: 'submit' })
    expect(decideTransition(item('rejected'), 'submitted', maya)).toMatchObject({ ok: true, kind: 'submit' })
  })
  it('assignee may withdraw a submission, nobody else can', () => {
    expect(decideTransition(item('submitted'), 'in_progress', maya)).toMatchObject({ ok: true, kind: 'withdraw' })
    expect(decideTransition(item('submitted'), 'in_progress', so)).toMatchObject({ ok: false, code: 'forbidden' })
  })
  it("a non-assignee cannot submit someone else's item", () => {
    expect(decideTransition(item('in_progress'), 'submitted', tl)).toMatchObject({ ok: false, status: 403 })
  })
  it('a read-only assignee cannot enter data', () => {
    const auditorItem = item('in_progress', { assigneeUserId: 'u-aud', assigneeEmail: 'aud@x.test', preparedBy: null })
    expect(decideTransition(auditorItem, 'submitted', auditor)).toMatchObject({ ok: false, code: 'forbidden' })
  })
})

describe('review / approve', () => {
  it('reviewer reviews, approver approves', () => {
    expect(decideTransition(item('submitted'), 'reviewed', tl)).toMatchObject({ ok: true, kind: 'review' })
    expect(decideTransition(item('reviewed'), 'approved', so)).toMatchObject({ ok: true, kind: 'approve' })
    expect(decideTransition(item('submitted'), 'approved', so)).toMatchObject({ ok: true, kind: 'approve' })
  })
  it('a reviewer without workflow.approve cannot approve', () => {
    expect(decideTransition(item('reviewed'), 'approved', tl)).toMatchObject({ ok: false, code: 'forbidden' })
  })
  it('a contributor cannot review or approve', () => {
    const other = item('submitted', {
      assigneeUserId: 'u-x',
      assigneeEmail: 'x@x.test',
      preparedBy: 'u-x',
      submittedBy: 'u-x',
    })
    expect(decideTransition(other, 'reviewed', maya)).toMatchObject({ ok: false, code: 'forbidden' })
    expect(decideTransition(other, 'approved', maya)).toMatchObject({ ok: false, code: 'forbidden' })
  })
  it('rejection and return need a note', () => {
    expect(decideTransition(item('submitted'), 'rejected', tl)).toMatchObject({
      ok: false,
      code: 'reason_required',
      status: 422,
    })
    expect(decideTransition(item('submitted'), 'rejected', tl, { reason: 'unit is wrong' })).toMatchObject({
      ok: true,
      kind: 'reject',
    })
    expect(decideTransition(item('reviewed'), 'submitted', so)).toMatchObject({ ok: false, code: 'reason_required' })
    expect(decideTransition(item('reviewed'), 'submitted', so, { reason: 'recheck' })).toMatchObject({ ok: true })
  })
  it('reopening approved data needs workflow.approve and a reason', () => {
    expect(decideTransition(item('approved'), 'in_progress', tl, { reason: 'x' })).toMatchObject({
      ok: false,
      code: 'forbidden',
    })
    expect(decideTransition(item('approved'), 'in_progress', so)).toMatchObject({ ok: false, code: 'reason_required' })
    expect(decideTransition(item('approved'), 'in_progress', so, { reason: 'restatement' })).toMatchObject({
      ok: true,
      kind: 'reopen',
    })
  })
})

describe('illegal transitions', () => {
  const cases: Array<[AssignmentFacts['status'], string]> = [
    ['not_started', 'approved'],
    ['in_progress', 'approved'],
    ['not_started', 'reviewed'],
    ['in_progress', 'reviewed'],
    ['approved', 'reviewed'],
    ['approved', 'submitted'],
    ['rejected', 'approved'],
    ['approved', 'rejected'],
    ['in_progress', 'not_started'],
    ['submitted', 'not_started'],
  ]
  it.each(cases)('%s → %s is refused even for an admin', (from, to) => {
    const d = decideTransition(
      item(from, { preparedBy: 'u-x', submittedBy: 'u-x', assigneeUserId: 'u-x', assigneeEmail: 'x@x.test' }),
      to,
      admin,
      { reason: 'r' },
    )
    expect(d.ok).toBe(false)
  })
  it('unknown status → 422', () => {
    expect(decideTransition(item('submitted'), 'published', so)).toMatchObject({
      ok: false,
      status: 422,
      code: 'unknown_status',
    })
  })
})

describe('four-eyes (segregation of duties)', () => {
  const own = item('submitted', {
    assigneeUserId: 'u-admin',
    assigneeEmail: 'admin@x.test',
    preparedBy: 'u-admin',
    submittedBy: 'u-admin',
  })
  it('the preparer cannot approve, review or reject their own submission — admin included', () => {
    expect(decideTransition(own, 'approved', admin)).toMatchObject({ ok: false, code: 'sod_violation', status: 403 })
    expect(decideTransition(own, 'reviewed', admin)).toMatchObject({ ok: false, code: 'sod_violation' })
    expect(decideTransition(own, 'rejected', admin, { reason: 'x' })).toMatchObject({
      ok: false,
      code: 'sod_violation',
    })
    expect(decideTransition({ ...own, status: 'reviewed' }, 'approved', admin)).toMatchObject({
      ok: false,
      code: 'sod_violation',
    })
  })
  it('someone who only edited the figures (prepared_by) is also excluded', () => {
    const edited = item('submitted', { preparedBy: 'u-so', submittedBy: 'u-maya' })
    expect(decideTransition(edited, 'approved', so)).toMatchObject({ ok: false, code: 'sod_violation' })
  })
  it('legacy rows without submitted_by fall back to the assignee', () => {
    const legacy = item('submitted', {
      assigneeUserId: 'u-so',
      assigneeEmail: 'so@x.test',
      preparedBy: null,
      submittedBy: null,
    })
    expect(decideTransition(legacy, 'approved', so)).toMatchObject({ ok: false, code: 'sod_violation' })
  })
  it('a different person may approve', () => {
    expect(decideTransition(own, 'approved', so)).toMatchObject({ ok: true })
  })
})

describe("undo of one's own decision", () => {
  const now = Date.parse('2026-11-05T10:00:00Z')
  const lt = (by: string, at: number) => ({
    from: 'reviewed' as const,
    to: 'approved' as const,
    by,
    at: new Date(at).toISOString(),
  })
  it('the approver can undo within the window', () => {
    const a = item('approved', { lastTransition: lt('u-so', now - 60_000) })
    expect(decideTransition(a, 'reviewed', so, { now })).toMatchObject({ ok: true, kind: 'undo' })
  })
  it('not after the window, and not by someone else', () => {
    expect(
      decideTransition(item('approved', { lastTransition: lt('u-so', now - UNDO_WINDOW_MS - 1) }), 'reviewed', so, {
        now,
      }).ok,
    ).toBe(false)
    expect(
      decideTransition(item('approved', { lastTransition: lt('u-other', now - 1000) }), 'reviewed', so, { now }).ok,
    ).toBe(false)
  })
})

describe('data edits', () => {
  it('only while editable', () => {
    expect(canEditData(item('in_progress'), maya).ok).toBe(true)
    expect(canEditData(item('submitted'), maya)).toMatchObject({ ok: false, status: 409 })
    expect(canEditData(item('approved'), admin)).toMatchObject({ ok: false, status: 409 })
  })
  it('only by the assignee or an assignment admin', () => {
    expect(canEditData(item('in_progress'), tl)).toMatchObject({ ok: false, status: 403 })
    expect(canEditData(item('in_progress'), admin).ok).toBe(true)
  })
})
