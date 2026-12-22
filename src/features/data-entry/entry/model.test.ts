import type { QuestionAssignment } from '../api'
import { entryModeParam, pickAssignment } from './model'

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
