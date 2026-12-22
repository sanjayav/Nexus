import type { Anomaly } from '../../lib/api/anomalies'
import {
  actionable,
  applySettled,
  countByType,
  execSummary,
  filterAnomalies,
  keyOf,
  scopeForRole,
  sevKey,
  statusOf,
  topEntities,
} from '../../features/analytics/anomalies/model'

const an = (over: Partial<Anomaly> = {}): Anomaly => ({
  id: 'x',
  assignment_id: 'a1',
  entity_id: 'e1',
  entity_name: 'Plant A',
  gri_code: '305-1',
  line_item: 'Scope 1',
  anomaly_type: 'yoy_spike',
  severity: 'warn',
  headline: 'Spike',
  detail: '',
  current: 2,
  prior: 1,
  prior_year: 2025,
  delta_pct: 100,
  z_score: null,
  status: 'approved',
  due_date: null,
  last_updated: null,
  ...over,
})

describe('anomaly model', () => {
  it('keys a finding by assignment and rule, and normalises severities', () => {
    expect(keyOf(an())).toBe('a1|yoy_spike')
    expect(sevKey('warning')).toBe('warning')
    expect(sevKey('bogus')).toBe('info')
  })

  it('starts from the saved triage state and lets this session override it', () => {
    const saved = an({
      triage_status: 'investigating',
      triage_note: 'Checking meter',
      triage_changed_at: '2026-12-01T00:00:00Z',
    })
    expect(statusOf({}, an())).toBe('open')
    expect(statusOf({}, saved)).toBe('investigating')
    expect(statusOf({ [keyOf(saved)]: 'resolved' }, saved)).toBe('resolved')
    expect(filterAnomalies([saved], 'all', 'investigating', {})).toHaveLength(1)
    expect(actionable([saved], {}, 'investigating')).toHaveLength(0)
  })

  it('defaults the scope by role', () => {
    expect(scopeForRole('data_contributor')).toEqual({ defaultScope: 'mine', canSeeAll: false })
    expect(scopeForRole('platform_admin')).toEqual({ defaultScope: 'all', canSeeAll: true })
    expect(scopeForRole('auditor')).toEqual({ defaultScope: 'role', canSeeAll: true })
    expect(scopeForRole('plant_manager')).toEqual({ defaultScope: 'role', canSeeAll: false })
  })

  it('filters by severity and session status, critical and biggest swing first', () => {
    const rows = [
      an({ assignment_id: 'a', severity: 'info', delta_pct: 900 }),
      an({ assignment_id: 'b', severity: 'critical', delta_pct: 10 }),
      an({ assignment_id: 'c', severity: 'warn', delta_pct: -80 }),
      an({ assignment_id: 'd', severity: 'warn', delta_pct: 30 }),
    ]
    expect(filterAnomalies(rows, 'all', 'all', {}).map((a) => a.assignment_id)).toEqual(['b', 'c', 'd', 'a'])
    expect(filterAnomalies(rows, 'warn', 'all', {}).map((a) => a.assignment_id)).toEqual(['c', 'd'])
    const statuses = { 'c|yoy_spike': 'resolved' as const }
    expect(filterAnomalies(rows, 'all', 'open', statuses).map((a) => a.assignment_id)).toEqual(['b', 'd', 'a'])
    expect(filterAnomalies(rows, 'all', 'resolved', statuses).map((a) => a.assignment_id)).toEqual(['c'])
  })

  it('ranks rule types and entities', () => {
    const summary = {
      total: 3,
      critical: 1,
      warn: 2,
      info: 0,
      suppressed_total: 0,
      by_type: { yoy_spike: 2, unit_change: 0, missing_evidence: 5 } as never,
    }
    expect(countByType(summary)).toEqual([
      { type: 'missing_evidence', count: 5 },
      { type: 'yoy_spike', count: 2 },
    ])
    expect(countByType(undefined)).toEqual([])
    const rows = [an({ entity_name: 'B' }), an({ entity_name: 'A', severity: 'critical' }), an({ entity_name: 'A' })]
    expect(topEntities(rows)).toEqual([
      { entity: 'A', count: 2, critical: 1 },
      { entity: 'B', count: 1, critical: 0 },
    ])
  })

  it('summarises open work for the executive sentence, ignoring suppressed flags', () => {
    const rows = [
      an({ assignment_id: 'a', severity: 'critical' }),
      an({ assignment_id: 'b', severity: 'critical', entity_id: 'e2' }),
      an({ assignment_id: 'c', suppressed: { by: 'x', reason: 'ok', at: '' } }),
    ]
    expect(execSummary(rows, { 'a|yoy_spike': 'resolved' })).toEqual({
      critical: 2,
      criticalOpen: 1,
      open: 1,
      entities: 2,
      total: 2,
    })
  })

  it('applies only the fulfilled results of a bulk change', () => {
    const items = [an({ assignment_id: 'a' }), an({ assignment_id: 'b' }), an({ assignment_id: 'c' })]
    expect(actionable(items, { 'b|yoy_spike': 'resolved' }, 'resolved').map((a) => a.assignment_id)).toEqual(['a', 'c'])
    const results: PromiseSettledResult<unknown>[] = [
      { status: 'fulfilled', value: undefined },
      { status: 'rejected', reason: new Error('nope') },
      { status: 'fulfilled', value: undefined },
    ]
    const r = applySettled({}, items, results, 'investigating')
    expect(r).toEqual({ next: { 'a|yoy_spike': 'investigating', 'c|yoy_spike': 'investigating' }, ok: 2, failed: 1 })
  })
})
