/** Data-quality anomalies (api/org anomaly-scan and anomaly actions). */
import type { AnomalyTriage } from '../../../shared/contracts/org'
import { request } from '../http/client'

export type AnomalyStatusValue = 'open' | 'investigating' | 'resolved' | 'dismissed'

export type AnomalySeverity = 'info' | 'warn' | 'critical'
export type AnomalyType =
  | 'yoy_spike'
  | 'magnitude_jump'
  | 'z_score_outlier'
  | 'trend_break'
  | 'unit_change'
  | 'missing_evidence'
  | 'late_submission'
  | 'narrative_gap'
  | 'peer_deviation'
export type AnomalyScope = 'role' | 'mine' | 'all'

export interface Anomaly extends Partial<AnomalyTriage> {
  id: string
  assignment_id: string
  entity_id: string
  entity_name: string
  gri_code: string
  line_item: string
  line_item_zh?: string | null
  anomaly_type: AnomalyType
  severity: AnomalySeverity
  headline: string
  detail: string
  /** i18n key prefix used to render headline/detail server-side, e.g. 'anomaly.yoy_spike'. */
  code?: string
  /** Interpolation values for `code` (lets a client re-template in another language). */
  params?: Record<string, string | number | null>
  current: number | null
  prior: number | null
  prior_year: number | null
  delta_pct: number | null
  z_score: number | null
  status: string
  due_date: string | null
  last_updated: string | null
  suppressed?: { by: string; reason: string; at: string }
}

export interface AnomalyScanResult {
  anomalies: Anomaly[]
  total: number
  summary: {
    total: number
    critical: number
    warn: number
    info: number
    suppressed_total: number
    by_type: Record<AnomalyType, number>
  }
}

export const anomaliesApi = {
  async anomalyScan(
    scope: AnomalyScope = 'role',
    opts: { includeSuppressed?: boolean; limit?: number } = {},
  ): Promise<AnomalyScanResult> {
    const qs = new URLSearchParams()
    qs.set('view', 'anomaly-scan')
    qs.set('scope', scope)
    if (opts.includeSuppressed) qs.set('include_suppressed', '1')
    if (opts.limit) qs.set('limit', String(opts.limit))
    const raw = await request<Partial<AnomalyScanResult>>(`/org?${qs.toString()}`)
    // Older API responses sometimes omit `summary` when there are no
    // assignments — normalise to the full shape so callers can safely
    // read .summary.critical / .summary.by_type.
    return {
      anomalies: raw.anomalies ?? [],
      total: raw.total ?? 0,
      summary: {
        total: raw.summary?.total ?? 0,
        critical: raw.summary?.critical ?? 0,
        warn: raw.summary?.warn ?? 0,
        info: raw.summary?.info ?? 0,
        suppressed_total: raw.summary?.suppressed_total ?? 0,
        by_type: raw.summary?.by_type ?? ({} as AnomalyScanResult['summary']['by_type']),
      },
    }
  },
  async suppressAnomaly(assignment_id: string, anomaly_type: string, reason: string): Promise<void> {
    await request('/org', { method: 'POST', json: { action: 'suppress-anomaly', assignment_id, anomaly_type, reason } })
  },
  async restoreAnomaly(assignment_id: string, anomaly_type: string): Promise<void> {
    await request('/org', { method: 'POST', json: { action: 'restore-anomaly', assignment_id, anomaly_type } })
  },

  // ── Anomaly status ───────────────────────────────────────────
  async updateAnomalyStatus(anomaly_key: string, status: AnomalyStatusValue, note?: string): Promise<void> {
    await request('/org', {
      method: 'POST',
      json: { action: 'update-anomaly-status', anomaly_key, status, note: note ?? null },
    })
  },
}
