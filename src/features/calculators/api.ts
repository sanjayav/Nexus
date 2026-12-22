/**
 * Calculators: facilities, saved activity data, PCAF financed emissions and
 * the emission-factor lookup the Scope 3 calculators run against.
 */
import type { EmissionFactorRow, Scope3ComputeContext } from '../../calculators/scope3'
import { request } from '../../lib/http/client'

export interface ApiFacility {
  id: string
  name: string
  code: string | null
  location: string | null
  country: string
  type: string | null
  latitude: number | null
  longitude: number | null
  production_volume: number
  is_active: boolean
  created_at: string
}

export const facilities = {
  list: () => request<ApiFacility[]>('/facilities'),
}

export const activityApi = {
  async saveActivityData(payload: {
    facility_id: string
    period_year: number
    period_month: number
    scope: 1 | 2 | 3
    category: string
    subcategory?: string
    fuel_type?: string
    activity_value: number
    activity_unit: string
    emission_factor?: number
    ef_source?: string
    co2e_tonnes: number
    co2?: number
    ch4?: number
    n2o?: number
    notes?: string
    source_calculator_id?: string
    source_method_id?: string
  }): Promise<{ id: string }> {
    return request('/activity-data', { method: 'POST', body: JSON.stringify(payload) })
  },
}

export type PcafAssetClass =
  | 'listed_equity'
  | 'corporate_bond'
  | 'business_loan'
  | 'unlisted_equity'
  | 'project_finance'
  | 'commercial_real_estate'
  | 'mortgage'
  | 'motor_vehicle_loan'
  | 'sovereign_debt'

export interface PcafCalculateResponse {
  attributionFactor: number
  financedScope1?: number
  financedScope2?: number
  financedScope3?: number
  financedTotal: number
  dataQualityScore: 1 | 2 | 3 | 4 | 5
  rationale: string
  warnings: string[]
  methodologyUrl: string
}

export interface PcafAsset {
  id: string
  org_id: string
  reporting_year: number
  asset_class: PcafAssetClass
  counterparty_name: string
  counterparty_sector: string | null
  counterparty_country: string | null
  outstanding_amount: number | string
  reporting_currency: string
  total_value: number | string | null
  total_value_basis: string | null
  attribution_factor: number | string
  reported_emissions_scope1: number | string | null
  reported_emissions_scope2: number | string | null
  reported_emissions_scope3: number | string | null
  estimated_emissions: number | string | null
  emissions_basis: 'reported' | 'physical_activity_estimate' | 'economic_estimate' | null
  financed_emissions_scope1: number | string | null
  financed_emissions_scope2: number | string | null
  financed_emissions_scope3: number | string | null
  financed_emissions_total: number | string
  data_quality_score: number
  data_quality_rationale: string | null
  notes: string | null
  created_by: string | null
  created_at: string
  updated_at: string
}

export interface PcafPortfolioSummary {
  reporting_year: number
  total_financed_emissions: number
  total_financed_scope1: number
  total_financed_scope2: number
  total_financed_scope3: number
  total_outstanding: number
  asset_count: number
  weighted_data_quality: number
  coverage_reported_pct: number
  coverage_estimated_pct: number
  by_asset_class: Array<{
    asset_class: PcafAssetClass
    asset_count: number
    outstanding_total: number
    financed_total: number
    financed_scope1: number
    financed_scope2: number
    financed_scope3: number
    weighted_dq: number
  }>
  top_emitters: Array<{
    id: string
    counterparty_name: string
    asset_class: PcafAssetClass
    outstanding_amount: number
    financed_emissions_total: number
    data_quality_score: number
  }>
}

export interface PcafCreateAssetBody {
  reportingYear: number
  assetClass: PcafAssetClass
  counterpartyName: string
  counterpartySector?: string
  counterpartyCountry?: string
  outstandingAmount: number
  reportingCurrency?: string
  totalValue?: number
  totalValueBasis?: string
  attributionFactor: number
  reportedEmissionsScope1?: number
  reportedEmissionsScope2?: number
  reportedEmissionsScope3?: number
  estimatedEmissions?: number
  emissionsBasis?: 'reported' | 'physical_activity_estimate' | 'economic_estimate'
  financedEmissionsScope1?: number
  financedEmissionsScope2?: number
  financedEmissionsScope3?: number
  financedEmissionsTotal: number
  dataQualityScore: 1 | 2 | 3 | 4 | 5
  dataQualityRationale?: string
  notes?: string
}

export const pcaf = {
  calculate: (body: { assetClass: PcafAssetClass; inputs: Record<string, unknown>; reportingYear: number }) =>
    request<PcafCalculateResponse>('/pcaf/calculate', { method: 'POST', body: JSON.stringify(body) }),
  listAssets: (year: number, assetClass?: PcafAssetClass) => {
    const qs = new URLSearchParams({ year: String(year) })
    if (assetClass) qs.set('asset_class', assetClass)
    return request<PcafAsset[]>(`/pcaf/assets?${qs.toString()}`)
  },
  createAsset: (body: PcafCreateAssetBody) =>
    request<PcafAsset>('/pcaf/assets', { method: 'POST', body: JSON.stringify(body) }),
  deleteAsset: (id: string) =>
    request<{ ok: boolean; id: string }>(`/pcaf/assets?id=${encodeURIComponent(id)}`, { method: 'DELETE' }),
  summary: (year: number) => request<PcafPortfolioSummary>(`/pcaf/portfolio-summary?year=${year}`),
  syncToScope3: (body: { reportingYear: number; facilityId: string; periodMonth?: number }) =>
    request<{
      ok: true
      activity_data_id: string
      asset_count: number
      total_financed_emissions: number
      weighted_data_quality: number
    }>('/pcaf/sync-scope3', { method: 'POST', body: JSON.stringify(body) }),
}

/**
 * Emission-factor lookup for the Scope 3 calculators (GET /api/emission-factors).
 * Picks the row matching `fuel_or_activity` when given, else the first row.
 * With no matching row it returns a 1 kgCO2e/unit row marked
 * `illustrative-fallback`, which the calculator shows as such.
 */
export function makeBrowserEFContext(): Scope3ComputeContext {
  return {
    lookupEF: async (q) => {
      try {
        const rows = await request<EmissionFactorRow[]>('/emission-factors', {
          query: { scope: q.scope, category: q.category, region: q.region },
        })
        if (q.fuel_or_activity) {
          const match = rows.find((r) => r.fuel_or_activity === q.fuel_or_activity)
          if (match) return match
        }
        if (rows.length > 0) return rows[0]
      } catch {
        /* fall through to the marked fallback row */
      }
      return {
        scope: q.scope,
        category: q.category,
        fuel_or_activity: q.fuel_or_activity,
        region: q.region ?? 'GLOBAL',
        unit: 'kgCO2e/unit',
        co2e_per_unit: 1,
        source: 'illustrative-fallback',
        notes: 'No matching EF row in DB; using 1 kgCO2e/unit placeholder.',
      }
    },
  }
}
