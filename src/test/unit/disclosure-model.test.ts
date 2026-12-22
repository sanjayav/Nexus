import { describe, expect, it } from 'vitest'
import type { QuestionAssignment } from '../../lib/api/assignments'
import type { NexusQuestionnaireItem } from '../../lib/api/collection'
import {
  buildBreakdown,
  buildSubsections,
  buildSummary,
  indexAssignments,
  nextStatusFor,
  resolveCell,
  workflowStatusOf,
} from '../../features/disclosure/editor/model'
import { orderItems } from '../../lib/itemOrder'

const item = (id: string, code: string, line: string, sub = 'E1-6 Gross GHG Emissions'): NexusQuestionnaireItem => ({
  id,
  section: 'Climate Change',
  subsection: sub,
  gri_code: code,
  line_item: line,
  unit: 'tCO2e',
  scope_split: null,
  default_workflow_role: 'FM',
  entry_mode_default: 'Manual',
  target_fy2026: null,
  footnote_refs: [],
  reporting_scope: 'group',
})

const assignment = (
  id: string,
  questionId: string,
  status: QuestionAssignment['status'],
  extra: Partial<QuestionAssignment> = {},
): QuestionAssignment => ({
  id,
  framework_id: 'csrd-e1',
  questionId,
  gri_code: 'E1-6',
  line_item: 'x',
  entityId: 'e1',
  assigneeId: 'u1',
  assigneeName: 'Maria Santos',
  assigneeEmail: 'fm@aeiforo.com',
  entry_modes: ['Manual'],
  used_mode: 'Manual',
  due_date: null,
  assigned_by: 'a',
  assigned_at: '2026-01-01',
  status,
  value: null,
  unit: 'tCO2e',
  evidence_ids: [],
  last_updated: '2026-02-01T00:00:00Z',
  ...extra,
})

const ITEMS = [
  item('q1', 'E1-6', 'Scope 1'),
  item('q2', 'E1-6', 'Scope 2'),
  item('q3', 'E1-5', 'Energy', 'E1-5 Energy'),
  item('q4', 'E1-5', 'Renewables', 'E1-5 Energy'),
]

describe('disclosure editor model', () => {
  it('orders disclosures numerically within a section and keeps line order', () => {
    const gri = (id: string, code: string, section = 'GRI 2') => ({ ...item(id, code, id, `${code} x`), section })
    const order = orderItems([
      gri('a', '2-10'),
      gri('b', '2-2'),
      gri('c', '305-1', 'GRI 305'),
      gri('d', '2-1'),
      gri('e', '2-2'),
    ]).map((i) => i.id)
    expect(order).toEqual(['d', 'b', 'e', 'a', 'c'])
  })

  it('keeps the latest assignment per item and ignores other frameworks', () => {
    const map = indexAssignments(
      [
        assignment('a1', 'q1', 'in_progress', { last_updated: '2026-01-01T00:00:00Z' }),
        assignment('a2', 'q1', 'submitted', { last_updated: '2026-03-01T00:00:00Z' }),
        assignment('a3', 'q2', 'approved', { framework_id: 'gri' }),
      ],
      'csrd-e1',
    )
    expect(map.get('q1')?.id).toBe('a2')
    expect(map.has('q2')).toBe(false)
  })

  it('derives subsection progress, the stage breakdown and the overall status', () => {
    const byItem = indexAssignments(
      [assignment('a1', 'q1', 'approved'), assignment('a2', 'q2', 'submitted'), assignment('a3', 'q3', 'rejected')],
      'csrd-e1',
    )
    const subs = buildSubsections(ITEMS, byItem)
    expect(subs).toEqual([
      expect.objectContaining({ id: 'Climate Change::E1-6 Gross GHG Emissions', code: 'E1-6', total: 2, completed: 2 }),
      expect.objectContaining({ id: 'Climate Change::E1-5 Energy', code: 'E1-5', total: 2, completed: 0 }),
    ])
    expect(buildBreakdown(ITEMS, byItem)).toEqual({ approved: 1, inReview: 1, drafted: 1 })
    expect(workflowStatusOf(0, 4)).toBe('draft')
    expect(workflowStatusOf(2, 4)).toBe('in_review')
    expect(workflowStatusOf(4, 4)).toBe('published')
    expect(workflowStatusOf(0, 0)).toBe('draft')
  })

  it('summarises a subsection with owners and the next empty cell', () => {
    const byItem = indexAssignments([assignment('a1', 'q3', 'approved', { value: 12 })], 'csrd-e1')
    const s = buildSummary(ITEMS, byItem, 'Climate Change::E1-5 Energy')
    expect(s).toMatchObject({
      scope: 'subsection',
      total: 2,
      approved: 1,
      notStarted: 1,
      owners: ['Maria Santos'],
      nextOpenId: 'q4',
    })
    expect(buildSummary(ITEMS, byItem, null)?.scope).toBe('framework')
    expect(buildSummary([], byItem, null)).toBeNull()
  })

  it('resolves library deep links by code and line, falling back to the code', () => {
    expect(resolveCell(ITEMS, 'E1-6', 'Scope 2')).toBe('q2')
    expect(resolveCell(ITEMS, 'E1-6', 'unknown line')).toBe('q1')
    expect(resolveCell(ITEMS, 'E1-6')).toBe('q1')
    expect(resolveCell(ITEMS, 'E9-9')).toBeNull()
  })

  it('moves a decision through review and approval', () => {
    expect(nextStatusFor('return', { status: 'submitted', canReview: true })).toBe('rejected')
    expect(nextStatusFor('pass', { status: 'submitted', canReview: true })).toBe('reviewed')
    expect(nextStatusFor('pass', { status: 'reviewed', canReview: false })).toBe('approved')
  })
})
