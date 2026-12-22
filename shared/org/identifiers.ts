/**
 * Chinese corporate identifiers — pure, isomorphic (API zod refinements and
 * SPA form validation use the same functions).
 *
 * 统一社会信用代码 (GB 32100-2015): 18 characters from the 31-character set
 * 0-9 A-H J-N P-R T U W-Y (no I, O, S, V, Z).
 *   1     登记管理部门码      2     机构类别码
 *   3–8   登记管理机关行政区划码 (digits)
 *   9–17  主体标识码 (organisation code)
 *   18    check character: C18 = 31 − (Σ value(ci)·wi mod 31), 31 → 0.
 */
export const USCC_CHARSET = '0123456789ABCDEFGHJKLMNPQRTUWXY'
const USCC_WEIGHTS = [1, 3, 9, 27, 19, 26, 16, 17, 20, 29, 25, 13, 8, 24, 10, 30, 28] as const

/** Upper-case and drop whitespace / hyphens (what people paste from a licence scan). */
export function normaliseUscc(raw: string): string {
  return String(raw ?? '')
    .toUpperCase()
    .replace(/[\s-]+/g, '')
}

/** The check character for the first 17 characters, or null when one is outside the charset. */
export function usccCheckChar(first17: string): string | null {
  if (first17.length !== 17) return null
  let sum = 0
  for (const [i, weight] of USCC_WEIGHTS.entries()) {
    const v = USCC_CHARSET.indexOf(first17.charAt(i))
    if (v < 0) return null
    sum += v * weight
  }
  const c = 31 - (sum % 31)
  // c is 1..31 → index 0..30, always inside the 31-character set.
  return USCC_CHARSET.charAt(c === 31 ? 0 : c)
}

export type UsccError = 'length' | 'charset' | 'region' | 'check'

/** Validate a 统一社会信用代码. Returns the normalised code or the first failing rule. */
export function validateUscc(raw: string): { ok: true; value: string } | { ok: false; error: UsccError } {
  const v = normaliseUscc(raw)
  if (v.length !== 18) return { ok: false, error: 'length' }
  for (const ch of v) if (!USCC_CHARSET.includes(ch)) return { ok: false, error: 'charset' }
  if (!/^\d{6}$/.test(v.slice(2, 8))) return { ok: false, error: 'region' }
  if (usccCheckChar(v.slice(0, 17)) !== v[17]) return { ok: false, error: 'check' }
  return { ok: true, value: v }
}

/** A 股 (SSE 60xxxx / STAR 688xxx, SZSE 00xxxx / ChiNext 30xxxx) or 北交所 (8/4/92…). */
export function isAShareCode(raw: string): boolean {
  const v = String(raw ?? '').trim()
  return /^(60|68|00|30)\d{4}$/.test(v) || /^(8|4|92)\d{4,5}$/.test(v)
}

/** H 股 / HKEX stock code: 4–5 digits (shown as 0XXXX.HK). */
export function isHShareCode(raw: string): boolean {
  return /^\d{4,5}$/.test(String(raw ?? '').trim())
}

export function formatHShareCode(raw: string): string {
  const v = String(raw ?? '').trim()
  return isHShareCode(v) ? `${v.padStart(5, '0')}.HK` : v
}

export const CONSOLIDATION_METHODS = ['operational_control', 'financial_control', 'equity_share'] as const
export type ConsolidationMethod = (typeof CONSOLIDATION_METHODS)[number]

export const LISTING_VENUES = [
  'sse_main',
  'sse_star',
  'szse_main',
  'szse_chinext',
  'bse',
  'hkex_main',
  'unlisted',
] as const
export type ListingVenue = (typeof LISTING_VENUES)[number]

/**
 * Entity tree levels for the setup checklist: 集团 → 二级单位 → 基地.
 * The stored `org_entities.type` values; a child must be one level deeper.
 */
export const ENTITY_LEVELS = ['group', 'subsidiary', 'plant'] as const
export type EntityLevel = (typeof ENTITY_LEVELS)[number]

/** Allowed parent types for each child type (legacy 'business_unit' / 'office' kept readable). */
export const ENTITY_PARENT_TYPES: Record<string, readonly string[]> = {
  group: [],
  subsidiary: ['group', 'business_unit', 'subsidiary'],
  business_unit: ['group'],
  plant: ['subsidiary', 'business_unit', 'group'],
  office: ['group', 'business_unit', 'subsidiary'],
}

/**
 * URL slug stem for an organisation name (ASCII only; CJK and other scripts
 * drop out, so a Chinese-only name falls back to "org"). Provisioning appends
 * a random suffix, so slugs never need a uniqueness retry loop.
 */
export function orgSlug(name: string): string {
  return (
    String(name ?? '')
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48)
      .replace(/-+$/g, '') || 'org'
  )
}
