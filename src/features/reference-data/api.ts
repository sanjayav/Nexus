/**
 * Reference data — endpoints behind the emission-factor library, the GWP
 * reference and the ESG data standard. Pages read these only through the
 * hooks in ./queries.
 */
import { request } from '../../lib/http/client'
import { emissionFactorsApi, type NewEmissionFactor, type PreferredEmissionFactor } from '../../lib/api/emissionFactors'
import { ai, type AiEfMatchRequest, type AiEfMatchResponse } from '../../lib/api/ai'

export type { NewEmissionFactor, PreferredEmissionFactor }
export type VendorFactorMatch = AiEfMatchResponse['match']
export type VendorMatchRegion = NonNullable<AiEfMatchRequest['region']>

/** One disclosure's row in the ESG data standard (GET /api/org?view=disclosure-standard). */
export interface DisclosureStandard {
  gri_code: string
  line_item: string
  line_item_zh?: string | null
  section: string | null
  subsection: string | null
  /** Simplified Chinese headings (null until the column is seeded). */
  section_zh?: string | null
  subsection_zh?: string | null
  unit: string | null
  framework_id: string
  definition: string | null
  calc_method: string | null
  cadence: 'daily' | 'monthly' | 'quarterly' | 'annual' | null
  data_owner_role: string | null
  reviewer_role: string | null
  approver_role: string | null
  cells: number
}

export const dataStandardApi = {
  async disclosureStandard(frameworkId?: string): Promise<DisclosureStandard[]> {
    const rows = await request<DisclosureStandard[]>('/org', {
      query: { view: 'disclosure-standard', ...(frameworkId ? { framework_id: frameworkId } : {}) },
    })
    return Array.isArray(rows) ? rows : []
  },
}

export const factorLibraryApi = {
  /** Every active factor with the org's preference flag (one preferred row per activity and region). */
  async list(): Promise<PreferredEmissionFactor[]> {
    const rows = await emissionFactorsApi.listEmissionFactors()
    return Array.isArray(rows) ? rows : []
  },
  create: (data: NewEmissionFactor) => emissionFactorsApi.createEmissionFactor(data),
  /** Soft delete: historical activity data keeps its reference. */
  remove: (id: string) => emissionFactorsApi.deleteEmissionFactor(id),
  /** AI picks the closest library factor for a supplier name. */
  async matchVendor(vendorName: string, region: VendorMatchRegion): Promise<VendorFactorMatch> {
    const res = await ai.matchEf({ vendorName, region, scope: 3 })
    return res.match
  },
}
