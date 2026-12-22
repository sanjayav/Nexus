/** The emission-factor library (api/emission-factors). */
import { request } from '../http/client'

/** Row from GET /api/emission-factors with the org-specific preference flag. */
export interface PreferredEmissionFactor {
  id: string
  scope: number
  category: string
  subcategory: string | null
  fuel_or_activity: string
  region: string
  unit: string
  co2e_per_unit: number | string
  co2_per_unit: number | string | null
  ch4_per_unit: number | string | null
  n2o_per_unit: number | string | null
  source: string
  source_version: string | null
  valid_from: string
  valid_to: string | null
  notes: string | null
  is_active: boolean
  created_at: string
  /** The row to use for its (scope, category, fuel_or_activity, region) group. */
  preferred: boolean
}

export interface NewEmissionFactor {
  scope: 1 | 2 | 3
  category: string
  subcategory?: string | null
  fuel_or_activity: string
  region?: string
  unit: string
  co2e_per_unit: number
  source: string
  source_version?: string | null
  valid_from: string
  valid_to?: string | null
  notes?: string | null
}

export const emissionFactorsApi = {
  // ── Emission factors — admin CRUD via /api/emission-factors ──
  /**
   * List factors with the org's preference applied: each (scope, category,
   * fuel_or_activity, region) group lists its `preferred` row first. China-market
   * orgs prefer official MEE / GB/T factors for CN regions over IEA.
   * `preferredOnly` returns one row per group.
   */
  async listEmissionFactors(
    params: {
      scope?: 1 | 2 | 3
      category?: string
      region?: string
      source?: string
      preferredOnly?: boolean
    } = {},
  ): Promise<PreferredEmissionFactor[]> {
    const q = new URLSearchParams()
    if (params.scope) q.set('scope', String(params.scope))
    if (params.category) q.set('category', params.category)
    if (params.region) q.set('region', params.region)
    if (params.source) q.set('source', params.source)
    if (params.preferredOnly) q.set('preferred_only', '1')
    const qs = q.toString()
    return request<PreferredEmissionFactor[]>(`/emission-factors${qs ? `?${qs}` : ''}`)
  },

  /** Soft-delete (is_active = false) so historical activity_data keeps its reference. Admin only. */
  async deleteEmissionFactor(id: string): Promise<void> {
    await request(`/emission-factors?id=${encodeURIComponent(id)}`, { method: 'DELETE' })
  },
  async createEmissionFactor(data: NewEmissionFactor): Promise<{ id: string }> {
    return request<{ id: string }>('/emission-factors', { method: 'POST', json: data })
  },
}
