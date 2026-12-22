/** Climate targets (api/org target actions). */
import { request } from '../../lib/http/client'

export interface OrgTarget {
  id: string
  framework_id: string
  kind: 'sbti_near_term' | 'sbti_long_term' | 'net_zero' | 'custom'
  label: string
  scope_coverage: string
  baseline_year: number
  baseline_value: number
  baseline_unit: string
  target_year: number
  target_reduction_pct: number
  status: 'committed' | 'validated' | 'achieved' | 'missed'
  validated_by: string | null
  notes: string | null
  created_at: string
  updated_at: string
}

/** Postgres NUMERIC columns arrive as strings; the UI works in numbers. */
const num = (v: unknown): number => {
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? n : 0
}

/** One stored target with numeric columns coerced (baseline, reduction, years). */
export function normaliseTarget(row: OrgTarget): OrgTarget {
  return {
    ...row,
    baseline_year: num(row.baseline_year),
    baseline_value: num(row.baseline_value),
    target_year: num(row.target_year),
    target_reduction_pct: num(row.target_reduction_pct),
  }
}

export const targetsApi = {
  // ── SBTi / climate targets ────────────────────────────
  async listTargets(): Promise<OrgTarget[]> {
    const rows = await request<OrgTarget[] | null>('/org?view=targets')
    return Array.isArray(rows) ? rows.map(normaliseTarget) : []
  },
  async upsertTarget(
    data: Partial<OrgTarget> &
      Pick<OrgTarget, 'kind' | 'label' | 'baseline_year' | 'baseline_value' | 'target_year' | 'target_reduction_pct'>,
  ): Promise<{ id: string }> {
    return request('/org', { method: 'POST', json: { action: 'upsert-target', ...data } })
  },
  async removeTarget(id: string): Promise<void> {
    await request('/org', { method: 'POST', json: { action: 'remove-target', id } })
  },
}
