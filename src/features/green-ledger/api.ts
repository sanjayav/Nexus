/** Green power certificates (绿证 / 绿电交易) and carbon credits (api/green-certificates). */
import { request } from '../../lib/http/client'

export type GreenInstrumentType = 'gec' | 'green_power_trade' | 'irec' | 'ppa' | 'other'
export type CarbonCreditStandard = 'CCER' | 'CEA' | 'VCS' | 'GS' | 'CDM' | 'other'

export interface GreenCertificate {
  id: string
  /** gec = 绿证, green_power_trade = 绿电交易 */
  instrument_type: GreenInstrumentType
  mwh: number
  period_start: string
  period_end: string
  certificate_id: string | null
  facility_id: string | null
  entity_id: string | null
  supplier: string | null
  energy_source: string | null
  province: string | null
  evidence_id: string | null
  notes: string | null
  created_at: string
  updated_at: string
}

export type GreenCertificateInput = Omit<
  GreenCertificate,
  | 'id'
  | 'created_at'
  | 'updated_at'
  | 'certificate_id'
  | 'facility_id'
  | 'entity_id'
  | 'supplier'
  | 'energy_source'
  | 'province'
  | 'evidence_id'
  | 'notes'
> &
  Partial<
    Pick<
      GreenCertificate,
      | 'certificate_id'
      | 'facility_id'
      | 'entity_id'
      | 'supplier'
      | 'energy_source'
      | 'province'
      | 'evidence_id'
      | 'notes'
    >
  >

export interface CarbonCredit {
  id: string
  standard: CarbonCreditStandard
  tco2e: number
  vintage: number | null
  registry_id: string | null
  project_name: string | null
  project_type: string | null
  retired: boolean
  retired_on: string | null
  reporting_year: number | null
  purpose: string | null
  evidence_id: string | null
  notes: string | null
  created_at: string
  updated_at: string
}

export type CarbonCreditInput = Pick<CarbonCredit, 'standard' | 'tco2e'> &
  Partial<Omit<CarbonCredit, 'id' | 'created_at' | 'updated_at' | 'standard' | 'tco2e'>>

export interface GreenLedgerTotals {
  year: number
  certificates: { total_mwh: number; by_type: Partial<Record<GreenInstrumentType, number>> }
  credits: {
    retired_tco2e: number
    ccer_retired_tco2e: number
    by_standard: Partial<Record<CarbonCreditStandard, number>>
    by_vintage: Record<string, number>
  }
  market_based_scope2: {
    purchased_mwh: number | null
    certified_mwh: number
    applied_certified_mwh: number
    residual_mwh: number | null
    residual_factor_kg_per_kwh: number | null
    market_based_tco2e: number | null
    note: string
  }
  cn_sse_climate: {
    carbon_credits_retired_tco2e: number
    ccer_retired_tco2e: number
    green_certificate_mwh: number
    green_power_trade_mwh: number
    renewable_share_pct: number | null
  }
}

export const greenLedger = {
  /** Requires data.view. */
  list: (year: number, kind?: 'eac' | 'credit') =>
    request<{ year: number; certificates: GreenCertificate[]; credits: CarbonCredit[]; totals: GreenLedgerTotals }>(
      `/green-certificates?year=${year}${kind ? `&kind=${kind}` : ''}`,
    ),
  /** Requires data.view. Overrides default to activity_data electricity and the CN residual factor (cn orgs). */
  totals: (year: number, opts: { purchasedMwh?: number; residualFactor?: number } = {}) => {
    const q = new URLSearchParams({ view: 'totals', year: String(year) })
    if (opts.purchasedMwh != null) q.set('purchased_mwh', String(opts.purchasedMwh))
    if (opts.residualFactor != null) q.set('residual_factor', String(opts.residualFactor))
    return request<GreenLedgerTotals>(`/green-certificates?${q.toString()}`)
  },
  /** Requires data.upload. */
  addCertificate: (input: GreenCertificateInput) =>
    request<{ certificate: GreenCertificate }>('/green-certificates', {
      method: 'POST',
      body: JSON.stringify({ kind: 'eac', ...input }),
    }),
  updateCertificate: (id: string, patch: Partial<GreenCertificateInput>) =>
    request<{ certificate: GreenCertificate }>(`/green-certificates?kind=eac&id=${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(patch),
    }),
  removeCertificate: (id: string) =>
    request<{ ok: true }>(`/green-certificates?kind=eac&id=${encodeURIComponent(id)}`, { method: 'DELETE' }),
  addCredit: (input: CarbonCreditInput) =>
    request<{ credit: CarbonCredit }>('/green-certificates', {
      method: 'POST',
      body: JSON.stringify({ kind: 'credit', ...input }),
    }),
  updateCredit: (id: string, patch: Partial<CarbonCreditInput>) =>
    request<{ credit: CarbonCredit }>(`/green-certificates?kind=credit&id=${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(patch),
    }),
  removeCredit: (id: string) =>
    request<{ ok: true }>(`/green-certificates?kind=credit&id=${encodeURIComponent(id)}`, { method: 'DELETE' }),
}
