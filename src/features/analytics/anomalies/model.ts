/**
 * Anomaly triage rules (pure, unit-tested): severity encodings, the triage
 * key, filters, distributions and the executive summary.
 *
 * Triage status (investigating / resolved / dismissed) is saved per anomaly
 * key through `update-anomaly-status`; the scan returns the saved state on
 * every anomaly (`triage_status` / `triage_note`). The page layers the
 * changes made in this session on top (StatusMap) so a change shows before
 * the next scan arrives.
 */
import type { PillTone } from '../../../ui'
import type {
  Anomaly,
  AnomalyScanResult,
  AnomalySeverity,
  AnomalyStatusValue,
  AnomalyType,
} from '../../../lib/api/anomalies'

export type SeverityKey = 'critical' | 'warn' | 'warning' | 'info'
export type ScopeValue = 'mine' | 'role' | 'all'
export type StatusFilter = 'all' | AnomalyStatusValue
export type SeverityFilter = 'all' | AnomalySeverity
export type StatusMap = Partial<Record<string, AnomalyStatusValue>>

export const SEVERITY_TONE: Record<SeverityKey, PillTone> = {
  critical: 'danger',
  warn: 'warning',
  warning: 'warning',
  info: 'info',
}
export const SEVERITY_VAR: Record<SeverityKey, string> = {
  critical: 'var(--status-danger)',
  warn: 'var(--status-warning)',
  warning: 'var(--status-warning)',
  info: 'var(--status-info)',
}
export const STATUS_TONE: Record<AnomalyStatusValue, PillTone> = {
  open: 'neutral',
  investigating: 'info',
  resolved: 'success',
  dismissed: 'neutral',
}

export const SEVERITY_FILTERS: SeverityFilter[] = ['all', 'critical', 'warn', 'info']
export const STATUS_FILTERS: StatusFilter[] = ['all', 'open', 'investigating', 'resolved', 'dismissed']
export const RULE_TYPES: AnomalyType[] = [
  'yoy_spike',
  'magnitude_jump',
  'z_score_outlier',
  'trend_break',
  'unit_change',
  'missing_evidence',
  'late_submission',
  'narrative_gap',
  'peer_deviation',
]

const SEVERITY_RANK: Record<SeverityKey, number> = { critical: 0, warn: 1, warning: 1, info: 2 }

export const sevKey = (s: string): SeverityKey =>
  s === 'critical' || s === 'warn' || s === 'warning' || s === 'info' ? s : 'info'

/** Stable triage key: one finding per assignment and rule. */
export const keyOf = (a: Pick<Anomaly, 'assignment_id' | 'anomaly_type'>) => `${a.assignment_id}|${a.anomaly_type}`

/** Status this session set, else the saved triage state from the scan, else open. */
export const statusOf = (statuses: StatusMap, a: Anomaly): AnomalyStatusValue =>
  statuses[keyOf(a)] ?? a.triage_status ?? 'open'

/** Who sees which scope by default, and who may widen to the whole organisation. */
export function scopeForRole(role: string): { defaultScope: ScopeValue; canSeeAll: boolean } {
  return {
    defaultScope: role === 'data_contributor' ? 'mine' : role === 'platform_admin' ? 'all' : 'role',
    canSeeAll: role === 'platform_admin' || role === 'group_sustainability_officer' || role === 'auditor',
  }
}

/** |Δ%| of a finding; NUMERIC values can arrive as strings. */
const toNumber = (v: unknown): number => Number(v) || 0
const swing = (a: Anomaly): number => Math.abs(toNumber(a.delta_pct))

/** Severity first (critical → info), then the largest swing. */
export function bySeverity(a: Anomaly, b: Anomaly): number {
  const r = SEVERITY_RANK[sevKey(a.severity)] - SEVERITY_RANK[sevKey(b.severity)]
  if (r !== 0) return r
  return swing(b) - swing(a)
}

export function filterAnomalies(
  anomalies: Anomaly[],
  severity: SeverityFilter,
  status: StatusFilter,
  statuses: StatusMap,
): Anomaly[] {
  return anomalies
    .filter(
      (a) => (severity === 'all' || a.severity === severity) && (status === 'all' || statusOf(statuses, a) === status),
    )
    .sort(bySeverity)
}

export function countByType(
  summary: AnomalyScanResult['summary'] | undefined,
): Array<{ type: AnomalyType; count: number }> {
  const entries = Object.entries(summary?.by_type ?? {}) as Array<[AnomalyType, number | string]>
  return entries
    .map(([type, count]) => ({ type, count: Number(count) || 0 }))
    .filter((r) => r.count > 0)
    .sort((a, b) => b.count - a.count)
}

export function topEntities(
  anomalies: Anomaly[],
  limit = 6,
): Array<{ entity: string; count: number; critical: number }> {
  const map = new Map<string, { count: number; critical: number }>()
  for (const a of anomalies) {
    const name = a.entity_name || '—'
    const cur = map.get(name) ?? { count: 0, critical: 0 }
    cur.count += 1
    if (a.severity === 'critical') cur.critical += 1
    map.set(name, cur)
  }
  return [...map.entries()]
    .map(([entity, v]) => ({ entity, ...v }))
    .sort((a, b) => b.count - a.count)
    .slice(0, limit)
}

/** The numbers behind the executive sentence. */
export function execSummary(anomalies: Anomaly[], statuses: StatusMap) {
  const live = anomalies.filter((a) => !a.suppressed)
  const open = live.filter((a) => statusOf(statuses, a) === 'open')
  return {
    critical: live.filter((a) => a.severity === 'critical').length,
    criticalOpen: open.filter((a) => a.severity === 'critical').length,
    open: open.length,
    entities: new Set(live.map((a) => a.entity_id || a.entity_name)).size,
    total: live.length,
  }
}

/** Which of the selected anomalies an action applies to (skips ones already in that status). */
export function actionable(selected: Anomaly[], statuses: StatusMap, status: AnomalyStatusValue): Anomaly[] {
  return selected.filter((a) => statusOf(statuses, a) !== status)
}

/** Fold Promise.allSettled results into the status map: only fulfilled keys change. */
export function applySettled(
  statuses: StatusMap,
  items: Anomaly[],
  results: PromiseSettledResult<unknown>[],
  status: AnomalyStatusValue,
): { next: StatusMap; ok: number; failed: number } {
  const next = { ...statuses }
  let ok = 0
  results.forEach((r, i) => {
    if (r.status === 'fulfilled') {
      next[keyOf(items[i])] = status
      ok += 1
    }
  })
  return { next, ok, failed: results.length - ok }
}
