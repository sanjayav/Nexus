import type { OrgTarget } from '../../features/analytics/api'
import { normaliseTarget } from '../../features/analytics/api'
import { computeTargetGap, scopesCovered } from '../../features/analytics/components/targetGap'
import { actualsFor } from '../../features/analytics/components/useEmissionsActuals'
import {
  formFor,
  groupByKind,
  kindOf,
  primaryTarget,
  progressOf,
  statusOf,
  summariseTargets,
  toInput,
  validateForm,
} from '../../features/analytics/targets/model'

const target = (over: Partial<OrgTarget> = {}): OrgTarget => ({
  id: 'a',
  framework_id: 'gri',
  kind: 'sbti_near_term',
  label: 'Near-term 42%',
  scope_coverage: 'Scope 1+2',
  baseline_year: 2020,
  baseline_value: 1000,
  baseline_unit: 'tCO2e',
  target_year: 2030,
  target_reduction_pct: 40,
  status: 'committed',
  validated_by: null,
  notes: null,
  created_at: '',
  updated_at: '',
  ...over,
})

describe('target gap maths', () => {
  it('reads the scopes a coverage label covers', () => {
    expect(scopesCovered('Scope 1+2')).toEqual([1, 2])
    expect(scopesCovered('Scope 3 only')).toEqual([3])
    expect(scopesCovered('')).toEqual([1, 2, 3])
    expect(scopesCovered(null)).toEqual([1, 2, 3])
  })

  it('draws a straight pathway and measures the gap at the latest actual', () => {
    const g = computeTargetGap(target(), [{ year: 2025, value: 900 }], 2026)
    expect(g.targetValue).toBe(600)
    expect(g.rows).toHaveLength(11)
    expect(g.rows[5]).toMatchObject({ year: 2025, pathway: 800, actual: 900, band: [800, 900] })
    expect(g).toMatchObject({
      latestYear: 2025,
      latest: 900,
      expected: 800,
      gap: 100,
      onTrack: false,
      yearsRemaining: 4,
    })
    expect(g.requiredAnnual).toBe(60)
    // interpolated band between the baseline and the first actual
    expect(g.rows[2].band?.[1]).toBeCloseTo(960)
  })

  it('is on track at or below the pathway and unknown without actuals', () => {
    expect(computeTargetGap(target(), [{ year: 2024, value: 700 }], 2026).onTrack).toBe(true)
    const none = computeTargetGap(target(), [], 2026)
    expect(none).toMatchObject({ latestYear: null, gap: null, onTrack: null, requiredAnnual: null })
    expect(none.rows.every((r) => r.band === null)).toBe(true)
  })

  it('tolerates stored NUMERIC strings', () => {
    const raw = { ...target(), baseline_value: '1000.00', target_reduction_pct: '40' } as unknown as OrgTarget
    expect(computeTargetGap(raw, [], 2026).targetValue).toBe(600)
    expect(normaliseTarget(raw)).toMatchObject({ baseline_value: 1000, target_reduction_pct: 40 })
  })

  it('sums only the covered scopes into actuals', () => {
    const history = [{ year: 2026, scope1: 10, scope2: 20, scope3: 300 }]
    expect(actualsFor(history, [1, 2])).toEqual([{ year: 2026, value: 30 }])
    expect(actualsFor([{ year: 2026, scope1: 0, scope2: 0, scope3: 0 }], [1])).toEqual([])
  })
})

describe('climate target model', () => {
  it('falls back to safe kinds and statuses', () => {
    expect(kindOf('weird')).toBe('custom')
    expect(statusOf('validated')).toBe('validated')
    expect(statusOf('??')).toBe('committed')
  })

  it('validates the editor form', () => {
    const ok = formFor(null, 2026)
    expect(ok).toMatchObject({
      kind: 'sbti_near_term',
      baseline_year: 2022,
      target_year: 2031,
      target_reduction_pct: 42,
    })
    expect(validateForm({ ...ok, label: 'x', baseline_value: 10 })).toEqual({})
    expect(
      validateForm({ ...ok, label: ' ', baseline_value: 0, target_year: 2020, target_reduction_pct: 120 }),
    ).toEqual({
      label: 'label',
      baseline_value: 'baseline',
      target_year: 'targetYear',
      target_reduction_pct: 'pct',
    })
    expect(validateForm({ ...ok, label: 'x', baseline_value: 1, baseline_year: Number.NaN })).toMatchObject({
      baseline_year: 'year',
    })
  })

  it('builds the upsert body, trimming the label and nulling empty notes', () => {
    const body = toInput({ ...formFor(null, 2026), label: '  Net zero  ', baseline_value: 5 }, 'gri', 'id-1')
    expect(body).toMatchObject({ id: 'id-1', framework_id: 'gri', label: 'Net zero', notes: null })
    expect('id' in toInput(formFor(null, 2026), 'gri')).toBe(false)
  })

  it('computes card progress against the pathway', () => {
    const tg = target()
    const p = progressOf(tg, computeTargetGap(tg, [{ year: 2025, value: 900 }], 2026))
    expect(p).toEqual({ targetValue: 600, achievedPct: 25, expectedPct: 50 })
    expect(progressOf(tg, null)).toMatchObject({ achievedPct: null, expectedPct: null })
  })

  it('picks, groups and summarises targets', () => {
    const ts = [
      target({ id: 'c', kind: 'custom', target_year: 2024, status: 'achieved' }),
      target({ id: 'n', kind: 'sbti_near_term', target_year: 2030, status: 'validated' }),
      target({ id: 'z', kind: 'net_zero', target_year: 2050 }),
    ]
    expect(primaryTarget(ts, null)?.id).toBe('n')
    expect(primaryTarget(ts, 'z')?.id).toBe('z')
    expect(primaryTarget([], null)).toBeNull()
    expect(groupByKind(ts).map((g) => g.kind)).toEqual(['sbti_near_term', 'net_zero', 'custom'])
    expect(summariseTargets(ts, 2026)).toEqual({ total: 3, validated: 2, nextYear: 2030, yearsLeft: 4 })
  })
})
