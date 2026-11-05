import { neon, type NeonQueryFunction } from '@neondatabase/serverless'
import { createPgSql, shouldUsePg } from './_pgSql.js'
import { REGION_ENV, type Region } from '../shared/regions.js'

export type { Region }
export type Sql = NeonQueryFunction<false, false>

/**
 * Build a `sql` client for a connection string. Neon HTTP in production;
 * node-postgres (via the Neon-compatible adapter in `_pgSql.ts`) when the URL
 * points at localhost / a unix socket, or when NEXUS_DB_DRIVER=pg. Set
 * NEXUS_DB_DRIVER=neon to force the Neon driver.
 */
export function createSql(url: string): Sql {
  if (shouldUsePg(url)) return createPgSql(url) as unknown as Sql
  return neon(url) as Sql
}

const connections: Record<string, Sql | null> = {}

/** Thrown when an org's residency region has no configured database. */
export class RegionNotConfiguredError extends Error {
  readonly region: Region
  constructor(region: Region) {
    super(`Data-residency region '${region}' is not configured (${REGION_ENV[region]} is unset). Refusing to fall back to another region.`)
    this.name = 'RegionNotConfiguredError'
    this.region = region
  }
}

/** True when the region's database URL is set. */
export function isRegionConfigured(region: Region): boolean {
  return Boolean(process.env[REGION_ENV[region]])
}

/**
 * Returns a SQL client (Neon, or pg for local URLs — see createSql) for a
 * data-residency region. `getDb()` = 'us' = DATABASE_URL (the control-plane DB
 * that holds users/orgs). EU / APAC / CN FAIL CLOSED: if DATABASE_URL_EU /
 * DATABASE_URL_APAC / DATABASE_URL_CN is unset this throws
 * RegionNotConfiguredError — residency is never silently downgraded to the US
 * database (shared/regions.ts).
 * Connections are cached per region.
 */
export function getDb(region: Region = 'us'): Sql {
  if (connections[region]) return connections[region]!
  const url = process.env[REGION_ENV[region]]
  if (!url) {
    if (region === 'us') throw new Error('DATABASE_URL not set')
    throw new RegionNotConfiguredError(region)
  }
  connections[region] = createSql(url)
  return connections[region]!
}
