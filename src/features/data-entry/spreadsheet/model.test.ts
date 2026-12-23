import type { QuestionAssignment } from '../api'
import {
  bulkEligible,
  clearedFilters,
  csvRows,
  engineSignature,
  filterRows,
  initialFramework,
  parseCellInput,
  rawCellText,
  sheetProgress,
  statusMoves,
} from './model'

const row = (over: Partial<QuestionAssignment> = {}): QuestionAssignment => ({
  id: 'a1',
  framework_id: 'gri',
  questionId: 'q1',
  gri_code: '305-1',
  line_item: 'Gross Scope 1 GHG emissions',
  line_item_zh: '范围1 温室气体排放总量',
  entityId: 'e1',
  assigneeId: 'u1',
  assigneeName: 'Maya',
  assigneeEmail: 'maya@example.com',
  entry_modes: ['Manual'],
  due_date: null,
  assigned_by: 'so',
  assigned_at: '',
  status: 'in_progress',
  value: null,
  response_type: 'numeric',
  canEdit: true,
  canReview: false,
  canApprove: false,
  ...over,
})

describe('parseCellInput', () => {
  const today = new Date(Date.UTC(2026, 11, 22))
  it('clears on empty input', () => {
    expect(parseCellInput('   ')).toEqual({ kind: 'clear' })
  })
  it('accepts numbers with separators, full-width digits and Chinese punctuation', () => {
    expect(parseCellInput('1,234.5')).toEqual({ kind: 'number', value: 1234.5 })
    expect(parseCellInput('１２３。５')).toEqual({ kind: 'number', value: 123.5 })
    expect(parseCellInput('-7')).toEqual({ kind: 'number', value: -7 })
  })
  it('keeps formulas and freezes TODAY() to the save date', () => {
    expect(parseCellInput('=SUM(D2:D4)')).toEqual({ kind: 'formula', formula: '=SUM(D2:D4)' })
    expect(parseCellInput('=TODAY()', today)).toEqual({ kind: 'formula', formula: '=DATE(2026,12,22)' })
  })
  it('rejects text that is neither', () => {
    expect(parseCellInput('twelve')).toEqual({ kind: 'invalid', text: 'twelve' })
  })
})

describe('rawCellText', () => {
  it('prefers the formula, then the number', () => {
    expect(rawCellText({ formula: '=D2*2', value: 4 })).toBe('=D2*2')
    expect(rawCellText({ formula: null, value: 4 })).toBe('4')
    expect(rawCellText({ formula: null, value: null })).toBe('')
  })
})

describe('filterRows / initialFramework', () => {
  const rows = [
    row(),
    row({
      id: 'a2',
      framework_id: 'csrd-e1',
      gri_code: 'E1-6',
      line_item: 'Water',
      line_item_zh: null,
      status: 'approved',
      entityId: 'e2',
    }),
  ]
  it('opens on the shell framework only when the caller has rows in it', () => {
    expect(initialFramework(rows, 'gri')).toBe('gri')
    expect(initialFramework(rows, 'issb-s2')).toBe('all')
  })
  it('filters by framework, status, entity and search (code, English or Chinese wording)', () => {
    const f = clearedFilters()
    expect(filterRows(rows, { ...f, framework: 'gri' }, 'en').map((r) => r.id)).toEqual(['a1'])
    expect(filterRows(rows, { ...f, status: 'approved' }, 'en').map((r) => r.id)).toEqual(['a2'])
    expect(filterRows(rows, { ...f, entity: 'e2' }, 'en').map((r) => r.id)).toEqual(['a2'])
    expect(filterRows(rows, { ...f, search: 'e1-6' }, 'en').map((r) => r.id)).toEqual(['a2'])
    expect(filterRows(rows, { ...f, search: '温室气体' }, 'zh').map((r) => r.id)).toEqual(['a1'])
  })
})

describe('statusMoves', () => {
  it('offers start, submit and withdraw to the assignee', () => {
    expect(statusMoves(row({ status: 'not_started' })).map((m) => m.to)).toEqual(['in_progress'])
    expect(statusMoves(row({ status: 'rejected' })).map((m) => m.to)).toEqual(['in_progress'])
    expect(statusMoves(row()).map((m) => m.to)).toEqual(['submitted'])
    expect(statusMoves(row({ status: 'submitted', canEdit: false })).map((m) => m.to)).toEqual(['in_progress'])
  })
  it('offers review and approval only where the server allows them', () => {
    expect(statusMoves(row({ status: 'submitted', canReview: true })).map((m) => m.to)).toEqual([
      'reviewed',
      'in_progress',
    ])
    expect(statusMoves(row({ status: 'reviewed', canApprove: true })).map((m) => m.to)).toEqual(['approved'])
    expect(statusMoves(row({ status: 'reviewed' }))).toEqual([])
    expect(statusMoves(row({ status: 'approved' }))).toEqual([])
  })
  it('never offers rejection (it needs a written reason)', () => {
    const all = (['not_started', 'in_progress', 'submitted', 'reviewed', 'approved', 'rejected'] as const).flatMap(
      (s) => statusMoves(row({ status: s, canReview: true, canApprove: true })),
    )
    expect(all.some((m) => m.to === 'rejected')).toBe(false)
  })
})

describe('bulkEligible', () => {
  const rows = [
    row({ id: 'a1', value: 5 }),
    row({ id: 'a2', value: null }),
    row({ id: 'a3', status: 'submitted', canApprove: true, value: 1 }),
    row({ id: 'a4', status: 'approved', value: 1 }),
    row({ id: 'a5', response_type: 'narrative', narrative_body: 'Policy text' }),
  ]
  const all = new Set(rows.map((r) => r.id))
  it('submits only editable rows that have an answer', () => {
    expect(bulkEligible(rows, all, 'submit').map((r) => r.id)).toEqual(['a1', 'a5'])
  })
  it('approves only rows the caller may approve', () => {
    expect(bulkEligible(rows, all, 'approve').map((r) => r.id)).toEqual(['a3'])
  })
  it('ignores unselected rows', () => {
    expect(bulkEligible(rows, new Set(['a2']), 'submit')).toEqual([])
  })
})

describe('sheetProgress', () => {
  it('counts what is still with the contributor, in review, approved and sent back', () => {
    const p = sheetProgress([
      row({ value: 1 }),
      row({ status: 'rejected', value: 2 }),
      row({ status: 'submitted', value: 3 }),
      row({ status: 'reviewed', value: 4 }),
      row({ status: 'approved', value: 5 }),
      row({ status: 'not_started' }),
    ])
    expect(p).toEqual({ total: 6, filled: 5, open: 3, inReview: 2, approved: 1, sentBack: 1 })
  })
})

describe('engineSignature / csvRows', () => {
  it('changes only when ids, order, values or formulas change', () => {
    const a = [row({ value: 1 }), row({ id: 'a2' })]
    expect(engineSignature(a)).toBe(engineSignature(a.map((r) => ({ ...r, status: 'submitted' as const }))))
    expect(engineSignature(a)).not.toBe(engineSignature([a[1], a[0]]))
    expect(engineSignature(a)).not.toBe(engineSignature([row({ value: 2 }), a[1]]))
  })
  it('exports a header and one line per row with the entity name', () => {
    const out = csvRows([row({ value: 3, formula: '=1+2' })], () => 'Eastern Plant')
    expect(out[0]).toEqual([
      'gri_code',
      'line_item',
      'unit',
      'value',
      'formula',
      'status',
      'assignee',
      'entity',
      'last_updated',
    ])
    expect(out[1]).toEqual([
      '305-1',
      'Gross Scope 1 GHG emissions',
      '',
      3,
      '=1+2',
      'in_progress',
      'Maya',
      'Eastern Plant',
      '',
    ])
  })
})
