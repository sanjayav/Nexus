/**
 * Organisation settings (api/org-settings.ts): market, data-residency facts,
 * ICP / MLPS, AI provider, locale defaults. Read by every member; written
 * with admin.org.
 */
import { request } from '../http/client'

export type AppLocale = 'en' | 'zh' | 'th'
export type OrgMarket = 'global' | 'cn'
export type AiProviderId = 'anthropic' | 'openai_compatible'
export type CrossBorderStatus =
  'not_assessed' | 'no_transfer' | 'exempt' | 'standard_contract' | 'certification' | 'security_assessment'
export type ListingVenue = 'SSE' | 'SZSE' | 'BSE' | 'HKEX' | 'OTHER'

export interface OrgSettings {
  org_id: string
  market: OrgMarket
  data_residency_region: 'us' | 'eu' | 'apac' | 'cn' | null
  /** ICP 备案号, e.g. 京ICP备12345678号-1 */
  icp_number: string | null
  /** 等保 (MLPS 2.0) level 1–5 */
  mlps_level: number | null
  cross_border_status: CrossBorderStatus | null
  ai_enabled: boolean
  /** null = automatic (cn → openai_compatible, else anthropic) */
  ai_provider: AiProviderId | null
  timezone: string | null
  currency: string | null
  /** 'MM-DD', null = 12-31 */
  fiscal_year_end: string | null
  listing_venues: ListingVenue[] | null
  updated_at: string | null
  updated_by: string | null
}

/** Data residency is fixed at provisioning: the server refuses a change (409 `residency_fixed`). */
export type OrgSettingsPatch = Partial<
  Omit<OrgSettings, 'org_id' | 'updated_at' | 'updated_by' | 'data_residency_region'>
>

export interface OrgAiAvailability {
  enabled: boolean
  disabled_reason: 'deployment' | 'organisation' | null
  provider: AiProviderId
  provider_label: string
  model: string | null
  configured: boolean
  supports: { pdf: boolean; images: boolean }
}

export interface OrgSettingsResponse {
  settings: OrgSettings
  /** false when the org has never saved settings (defaults shown). */
  stored: boolean
  effective: {
    default_locale: AppLocale
    timezone: string
    currency: string | null
    fiscal_year_end: string
    ai_provider: AiProviderId
  }
  ai: OrgAiAvailability
  changes?: Record<string, { from: unknown; to: unknown }>
}

export const orgSettings = {
  /** Any signed-in member. */
  get: () => request<OrgSettingsResponse>('/org-settings'),
  /** Requires admin.org. Unknown keys → 400. */
  update: (patch: OrgSettingsPatch) => request<OrgSettingsResponse>('/org-settings', { method: 'PUT', json: patch }),
}
