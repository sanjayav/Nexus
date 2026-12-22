import { act, renderHook, waitFor } from '@testing-library/react'
import type { QuestionAssignment } from '../api'
import { useFormulaEngine } from './useFormulaEngine'

const row = (id: string, value: number | null, formula: string | null = null): QuestionAssignment => ({
  id,
  framework_id: 'gri',
  questionId: id,
  gri_code: id,
  line_item: id,
  entityId: 'e1',
  assigneeId: 'u1',
  assigneeName: 'Maya',
  assigneeEmail: 'm@example.com',
  entry_modes: ['Manual'],
  due_date: null,
  assigned_by: 'so',
  assigned_at: '',
  status: 'in_progress',
  value,
  formula,
})

describe('useFormulaEngine', () => {
  it('loads HyperFormula lazily, labels cells by grid row and computes formulas', async () => {
    const rows = [row('a', 10), row('b', 32), row('c', null, '=SUM(D1:D2)')]
    const { result } = renderHook(() => useFormulaEngine(rows))
    expect(result.current.ready).toBe(false)
    // Before the engine loads, cells show the stored value.
    expect(result.current.cellOf(rows[2]).computed).toBeNull()
    await waitFor(
      () => {
        expect(result.current.ready).toBe(true)
      },
      { timeout: 10000 },
    )
    expect(result.current.labelOf('a')).toBe('D1')
    expect(result.current.labelOf('missing')).toBe('')
    expect(result.current.cellOf(rows[2])).toEqual({ raw: '=SUM(D1:D2)', computed: 42 })
    let out: unknown
    act(() => {
      out = result.current.evaluate('b', '=D1*3')
    })
    expect(out).toBe(30)
    expect(result.current.cellOf(rows[2]).computed).toBe(40)
  }, 15000)
})
