import type { NexusQuestionnaireItem } from '../../lib/api/collection'
import type { QuestionAssignment } from '../../lib/api/assignments'
import type { OrgEntity } from '../../lib/api/org'
import { buildRollup } from '../../lib/rollup'
import {
  allIds,
  defaultQuestion,
  filterQuestions,
  isFullyApproved,
  scopeQuestions,
  scopeTotals,
  shareOf,
} from '../../features/analytics/rollup/model'

const q = (id: string, gri_code: string, line_item: string, line_item_zh: string | null = null) =>
  ({
    id,
    gri_code,
    line_item,
    line_item_zh,
    section: 'Emissions',
    subsection: 'GHG',
    unit: 'tCO2e',
    scope_split: null,
  }) as NexusQuestionnaireItem

const ent = (id: string, parentId: string | null, type: OrgEntity['type'], equity?: number): OrgEntity => ({
  id,
  parentId,
  type,
  name: id,
  equity,
  createdAt: '',
})
const asg = (questionId: string, entityId: string, value: number | null, status: QuestionAssignment['status']) =>
  ({ id: `${questionId}-${entityId}`, questionId, entityId, value, status, unit: 'tCO2e' }) as QuestionAssignment

const questions = [
  q('q1', '305-1', 'Direct (Scope 1) GHG emissions', '直接（范围一）温室气体排放'),
  q('q2', '305-2', 'Energy indirect (Scope 2) GHG emissions'),
  q('q4', '305-4', 'GHG emissions intensity'),
  q('q9', '302-1', 'Energy consumption within the organization'),
]
const entities = [
  ent('G', null, 'group'),
  ent('S', 'G', 'subsidiary', 50),
  ent('P1', 'S', 'plant'),
  ent('P2', 'G', 'plant'),
]
const assignments = [
  asg('q1', 'P1', 100, 'approved'),
  asg('q1', 'P2', 40, 'submitted'),
  asg('q2', 'P2', 10, 'not_started'),
]

describe('rollup model', () => {
  it('finds the scope questions by code', () => {
    expect(scopeQuestions(questions).map((x) => x?.id)).toEqual(['q1', 'q2', undefined])
  })

  it('totals each scope with equity weighting, skipping missing scopes', () => {
    const s = scopeTotals(questions, entities, assignments)
    expect(s.map((x) => [x.scope, x.value, x.has, x.approved, x.total])).toEqual([
      [1, 90, true, 1, 2],
      [2, 0, false, 0, 1],
    ])
  })

  it('searches by code, English and Chinese wording', () => {
    expect(filterQuestions(questions, '302').map((x) => x.id)).toEqual(['q9'])
    expect(filterQuestions(questions, 'INTENSITY').map((x) => x.id)).toEqual(['q4'])
    expect(filterQuestions(questions, '范围一').map((x) => x.id)).toEqual(['q1'])
    expect(filterQuestions(questions, '  ')).toHaveLength(4)
  })

  it('preselects the first disclosure with assignments', () => {
    expect(defaultQuestion(questions, [asg('q2', 'P2', 1, 'approved')])).toBe('q2')
    expect(defaultQuestion(questions, [])).toBe('q1')
    expect(defaultQuestion([], [])).toBeNull()
  })

  it('walks the tree for ids, shares and approval', () => {
    const root = buildRollup('q1', entities, assignments)
    expect(root).not.toBeNull()
    if (!root) return
    expect([...allIds(root)].sort()).toEqual(['G', 'P1', 'P2', 'S'])
    const sub = root.children.find((c) => c.entity.id === 'S')
    expect(sub && shareOf(sub, root)).toBeCloseTo(55.56, 1)
    expect(isFullyApproved(root)).toBe(false)
    expect(isFullyApproved(buildRollup('q1', entities, [asg('q1', 'P1', 1, 'approved')]))).toBe(true)
    expect(isFullyApproved(null)).toBe(false)
  })
})
