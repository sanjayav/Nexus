import type { QuestionAssignment } from '../api'
import { entryModeParam, outlineOrder, outlineProgress, outlineState, pickAssignment } from './model'

const a = (id: string, questionId: string, status: QuestionAssignment['status']) =>
  ({ id, questionId, status }) as QuestionAssignment

describe('pickAssignment', () => {
  const mine = [a('x1', 'q1', 'approved'), a('x2', 'q1', 'in_progress'), a('x3', 'q2', 'not_started')]
  it('honours ?assignment= when it belongs to the question', () => {
    expect(pickAssignment(mine, 'q1', 'x1')?.id).toBe('x1')
  })
  it('otherwise opens the caller’s open assignment, then any of theirs', () => {
    expect(pickAssignment(mine, 'q1', null)?.id).toBe('x2')
    expect(pickAssignment(mine, 'q1', 'x3')?.id).toBe('x2')
    expect(pickAssignment([mine[0]], 'q1', null)?.id).toBe('x1')
  })
  it('returns null when the caller has none for the question', () => {
    expect(pickAssignment(mine, 'q9', null)).toBeNull()
  })
})

describe('entryModeParam', () => {
  it('accepts only the two entry modes', () => {
    expect(entryModeParam('Manual')).toBe('Manual')
    expect(entryModeParam('Calculator')).toBe('Calculator')
    expect(entryModeParam('Connector')).toBeNull()
    expect(entryModeParam(null)).toBeNull()
  })
})

describe('entry outline', () => {
  const row = (id: string, gri_code: string, status: QuestionAssignment['status'], entityId = 'e1') =>
    ({ id, questionId: id, gri_code, status, entityId }) as QuestionAssignment

  it('maps every workflow status to a completion glyph', () => {
    expect(outlineState('not_started')).toBe('todo')
    expect(outlineState('in_progress')).toBe('started')
    expect(outlineState('rejected')).toBe('returned')
    expect(outlineState('submitted')).toBe('submitted')
    expect(outlineState('reviewed')).toBe('submitted')
    expect(outlineState('approved')).toBe('approved')
  })

  it('counts tasks handed on, not drafts or returns', () => {
    const rows = [
      row('a', '305-1', 'approved'),
      row('b', '305-2', 'submitted'),
      row('c', '305-3', 'in_progress'),
      row('d', '305-4', 'rejected'),
    ]
    expect(outlineProgress(rows)).toEqual({ done: 2, total: 4 })
  })

  it('orders by indicator code numerically, then entity, without mutating the input', () => {
    const rows = [
      row('a', '305-10', 'not_started'),
      row('b', '305-2', 'not_started', 'e2'),
      row('c', '305-2', 'not_started'),
    ]
    expect(outlineOrder(rows).map((r) => r.id)).toEqual(['c', 'b', 'a'])
    expect(rows.map((r) => r.id)).toEqual(['a', 'b', 'c'])
  })
})
