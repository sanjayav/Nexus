/**
 * Data-residency regions — one list for the API (DB routing, tokens,
 * registration, provisioning) and the SPA (labels).
 *
 * Every region except `us` FAILS CLOSED: when its database URL is unset,
 * `getDb(region)` throws instead of falling back to another region, and
 * registration / provisioning refuse to create an org there.
 *
 * `cn` is the mainland-China stack (Alibaba Cloud, East China 2 / Shanghai).
 * A mainland deployment also needs ICP filing, MLPS 2.0 and onshore services;
 * see README §8. Setting DATABASE_URL_CN only routes data; it does not make a
 * deployment compliant.
 */
export const REGIONS = ['us', 'eu', 'apac', 'cn'] as const
export type Region = (typeof REGIONS)[number]

/** Env var holding each region's Postgres URL. */
export const REGION_ENV: Record<Region, string> = {
  us: 'DATABASE_URL',
  eu: 'DATABASE_URL_EU',
  apac: 'DATABASE_URL_APAC',
  cn: 'DATABASE_URL_CN',
}

export interface RegionInfo {
  id: Region
  /** Where the data is stored, as shown to tenant admins and operators. */
  residency: { en: string; zh: string }
}

export const REGION_INFO: Record<Region, RegionInfo> = {
  us: { id: 'us', residency: { en: 'United States', zh: '美国' } },
  eu: { id: 'eu', residency: { en: 'European Union', zh: '欧盟' } },
  apac: { id: 'apac', residency: { en: 'Asia-Pacific', zh: '亚太' } },
  cn: { id: 'cn', residency: { en: 'Mainland China (Alibaba Cloud Shanghai)', zh: '中国大陆（阿里云华东 2 上海）' } },
}

/** Strict parse: a known region id, else undefined (callers decide the default). */
export function parseRegion(value: unknown): Region | undefined {
  return typeof value === 'string' && (REGIONS as readonly string[]).includes(value) ? (value as Region) : undefined
}

/** Region stored on an org row → region for tokens and DB routing. Unknown / null → 'us' (the control plane). */
export function orgRegion(value: unknown): Region {
  return parseRegion(value) ?? 'us'
}

export function residencyLabel(region: Region, locale: string): string {
  return locale.startsWith('zh') ? REGION_INFO[region].residency.zh : REGION_INFO[region].residency.en
}
