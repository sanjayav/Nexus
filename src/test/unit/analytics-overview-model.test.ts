import type { QuestionAssignment } from '../../lib/api/assignments'
import type { OrgEntity } from '../../lib/api/org'
import type { Topic } from '../../features/analytics/materiality/api'
import {
  comparableAssignments,
  computeCoverage,
  computeDqi,
  computePlantScores,
  computeScopeSplit,
  computeVariance,
  scoreTone,
  type Hist,
} from '../../features/analytics/overview/model'

const a = (over: Partial<QuestionAssignment> = {}): QuestionAssignment =>
  ({
    id: 'a1',
    framework_id: 'gri',
    questionId: 'q1',
    gri_code: '305-1',
    line_item: 'Scope 1',
    unit: 'tCO2e',
    entityId: 'p1',
    status: 'approved',
    value: 100,
    response_type: 'numeric',
    evidence_ids: [],
    due_date: null,
    assigned_at: '2026-01-01T00:00:00Z',
    last_updated: '2026-01-11T00:00:00Z',
    ...over,
  }) as QuestionAssignment

const site = (id: string, name = id, type: OrgEntity['type'] = 'plant'): OrgEntity => ({
  id,
  parentId: null,
  type,
  name,
  createdAt: '',
})

const topic = (over: Partial<Topic> = {}): Topic => ({
  id: 't1',
  framework_id: 'gri',
  topic_name: 'Climate',
  topic_category: 'E',
  linked_gri_codes: ['305-1', '305-2'],
  impact_score: null,
  financial_score: null,
  likelihood: null,
  severity: null,
  time_horizon: null,
  is_material: true,
  threshold: null,
  dma_status: 'material',
  rationale: null,
  ...over,
})

describe('analytics overview model', () => {
  it('bands scores into strong, improving and needs work', () => {
    expect(scoreTone(85)).toBe('success')
    expect(scoreTone(65)).toBe('warning')
    expect(scoreTone(64)).toBe('danger')
  })

  it('only compares approved numeric figures that carry a value', () => {
    const rows = [
      a({ id: 'ok' }),
      a({ id: 'narr', response_type: 'narrative' }),
      a({ id: 'draft', status: 'in_progress' }),
      a({ id: 'blank', value: null }),
    ]
    expect(comparableAssignments(rows).map((r) => r.id)).toEqual(['ok'])
  })

  it('returns no quality index without assignments, and weights the five components', () => {
    expect(computeDqi([], new Map())).toBeNull()
    const dqi = computeDqi([a(), a({ id: 'a2', status: 'rejected', value: null })], new Map())!
    expect(dqi.counts).toEqual({ total: 2, approved: 1, rejected: 1 })
    const byKey = Object.fromEntries(dqi.components.map((c) => [c.key, c.value]))
    expect(byKey).toEqual({ completeness: 50, timeliness: 100, evidence: 0, rework: 50, variance: 100 })
    // 50·.35 + 100·.15 + 0·.2 + 50·.15 + 100·.15 = 55
    expect(dqi.composite).toBe(55)
  })

  it('flags year-on-year movement and coerces numeric strings from the database', () => {
    const hist = new Map<string, Hist>([
      [
        'q1',
        [
          { year: 2023, value: 50, source_report: '' },
          { year: 2024, value: '80' as unknown as number, source_report: '' },
        ],
      ],
      ['q2', [{ year: 2024, value: 100, source_report: '' }]],
      ['q3', [{ year: 2024, value: 0, source_report: '' }]],
    ])
    const rows = computeVariance(
      [
        a({ id: 'big', questionId: 'q1', value: 100 }),
        a({ id: 'small', questionId: 'q2', value: 104 }),
        a({ id: 'zero', questionId: 'q3', value: 5 }),
        a({ id: 'new', questionId: 'q4', value: 5 }),
      ],
      hist,
    )
    expect(rows[0]).toMatchObject({
      assignment: { id: 'big' },
      priorYear: 2024,
      priorValue: 80,
      delta: 25,
      flag: 'warn',
    })
    expect(rows.find((r) => r.assignment.id === 'small')).toMatchObject({ flag: 'ok' })
    expect(rows.find((r) => r.assignment.id === 'zero')).toMatchObject({ delta: null, flag: 'no-baseline' })
    expect(rows.find((r) => r.assignment.id === 'new')).toMatchObject({ priorYear: null, flag: 'no-baseline' })
  })

  it('scores sites with assignments and leaves out empty ones', () => {
    const now = Date.parse('2026-06-01T00:00:00Z')
    const scores = computePlantScores(
      [site('p1', 'North'), site('p2', 'South'), site('p3', 'Empty'), site('g', 'Group', 'group')],
      [
        a({ id: '1', entityId: 'p1' }),
        a({ id: '2', entityId: 'p2', status: 'in_progress', due_date: '2026-03-01' }),
        a({ id: '3', entityId: 'p2' }),
      ],
      now,
    )
    expect(scores.map((s) => s.plant.name)).toEqual(['North', 'South'])
    expect(scores[0]).toMatchObject({ completion: 100, score: 100, avgDays: 10 })
    expect(scores[1]).toMatchObject({ completion: 50, overdue: 1, score: 50 })
  })

  it('reports material-topic coverage for the active framework, least covered first', () => {
    const rows = computeCoverage(
      [
        topic(),
        topic({ id: 't2', topic_name: 'Water', linked_gri_codes: ['303-5'] }),
        topic({ id: 't3', dma_status: 'not_material' as Topic['dma_status'] }),
        topic({ id: 't4', framework_id: 'cn-sse' }),
      ],
      [a({ gri_code: '305-1' }), a({ id: 'w', gri_code: '303-5', status: 'submitted' })],
      'gri',
    )
    expect(rows.map((r) => r.topic.id)).toEqual(['t2', 't1'])
    expect(rows[1]).toMatchObject({ total: 2, covered: 1, approved: 1, coveragePct: 50, approvedPct: 50 })
    expect(rows[0]).toMatchObject({ covered: 1, approved: 0, approvedPct: 0 })
  })

  it('splits approved Scope 1/2/3 by site, largest first', () => {
    const rows = computeScopeSplit(
      [site('p1', 'North'), site('p2', 'South')],
      [
        a({ entityId: 'p1', gri_code: '305-1', value: 10 }),
        a({ entityId: 'p2', gri_code: '305-2', value: '40' as unknown as number }),
        a({ entityId: 'p2', gri_code: '305-3', value: 5, status: 'submitted' }),
      ],
    )
    expect(rows).toEqual([
      { label: 'South', s1: 0, s2: 40, s3: 0, total: 40 },
      { label: 'North', s1: 10, s2: 0, s3: 0, total: 10 },
    ])
  })
})
