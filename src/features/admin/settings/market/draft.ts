import type {
  CrossBorderStatus,
  ListingVenue,
  OrgMarket,
  OrgSettings,
  OrgSettingsPatch,
} from '../../../../lib/api/orgSettings'

/** Mirrors server/tenancy/orgSettings.ts (ICP_PATTERN). */
export const ICP_PATTERN = /^[一-龥]ICP[备证]\d{4,12}号(-\d{1,3})?$/
export const RESIDENCY = ['us', 'eu', 'apac', 'cn'] as const
export type Residency = (typeof RESIDENCY)[number]
export const asResidency = (v: string | null | undefined): Residency | null =>
  v && (RESIDENCY as readonly string[]).includes(v) ? (v as Residency) : null
export const CROSS_BORDER: CrossBorderStatus[] = [
  'not_assessed',
  'no_transfer',
  'exempt',
  'standard_contract',
  'certification',
  'security_assessment',
]
export const VENUES: ListingVenue[] = ['SSE', 'SZSE', 'BSE', 'HKEX', 'OTHER']
export const TIMEZONES = [
  'Asia/Shanghai',
  'Asia/Hong_Kong',
  'Asia/Singapore',
  'Asia/Tokyo',
  'Europe/London',
  'Europe/Paris',
  'Europe/Berlin',
  'America/New_York',
  'America/Los_Angeles',
  'UTC',
]
export const CURRENCIES = ['CNY', 'HKD', 'USD', 'EUR', 'GBP', 'SGD', 'JPY']

/** The editable market & compliance form, as strings the controls hold. */
export interface Draft {
  market: OrgMarket
  icp_number: string
  mlps_level: string
  cross_border_status: string
  timezone: string
  currency: string
  fy_month: string
  fy_day: string
  listing_venues: ListingVenue[]
}

export function toDraft(s: OrgSettings): Draft {
  const [m = '', d = ''] = (s.fiscal_year_end ?? '').split('-')
  return {
    market: s.market,
    icp_number: s.icp_number ?? '',
    mlps_level: s.mlps_level != null ? String(s.mlps_level) : '',
    cross_border_status: s.cross_border_status ?? '',
    timezone: s.timezone ?? '',
    currency: s.currency ?? '',
    fy_month: m,
    fy_day: d,
    listing_venues: s.listing_venues ?? [],
  }
}

export function toPatch(d: Draft): OrgSettingsPatch {
  return {
    market: d.market,
    icp_number: d.icp_number.trim() || null,
    mlps_level: d.mlps_level ? Number(d.mlps_level) : null,
    cross_border_status: (d.cross_border_status || null) as CrossBorderStatus | null,
    timezone: d.timezone || null,
    currency: d.currency || null,
    fiscal_year_end: d.fy_month && d.fy_day ? `${d.fy_month}-${d.fy_day}` : null,
    listing_venues: d.listing_venues.length ? VENUES.filter((v) => d.listing_venues.includes(v)) : null,
  }
}

/** Only the keys that differ from what's stored. */
export function diff(a: OrgSettingsPatch, b: OrgSettingsPatch): OrgSettingsPatch {
  const out: Record<string, unknown> = {}
  for (const k of Object.keys(a) as (keyof OrgSettingsPatch)[]) {
    if (JSON.stringify(a[k] ?? null) !== JSON.stringify(b[k] ?? null)) out[k] = a[k]
  }
  return out
}

/** Days in a month of a non-leap year; 02-29 is never a valid year end. */
export function daysIn(month: string): number {
  const m = Number(month)
  if (!m) return 31
  return new Date(Date.UTC(2023, m, 0)).getUTCDate()
}

export function validate(d: Draft): { icpInvalid: boolean; fyInvalid: boolean } {
  return {
    icpInvalid: !!d.icp_number.trim() && !ICP_PATTERN.test(d.icp_number.trim()),
    fyInvalid: !!d.fy_month !== !!d.fy_day,
  }
}

/** Props every market sub-section shares. */
export interface DraftSectionProps {
  draft: Draft
  set: <K extends keyof Draft>(key: K, value: Draft[K]) => void
  disabled: boolean
  /** Prefix for control ids (useId of the container). */
  uid: string
}
