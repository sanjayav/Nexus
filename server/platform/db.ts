/**
 * Database access per data-residency region.
 *
 * PRIMARY_DATA_REGION (server env, one of shared/regions.ts REGIONS; default
 * 'us' for backward compatibility) names the region whose database is
 * DATABASE_URL. That database is also the control plane: users, organisations,
 * sessions, rate limits and the platform console live there.
 *
 * Every other region has its own variable, DATABASE_URL_<REGION> (for
 * example DATABASE_URL_EU, or DATABASE_URL_US when the primary is 'apac'),
 * and FAILS CLOSED: when it is unset, getDb(region) throws
 * RegionNotConfiguredError — residency is never silently moved to another
 * database.
 *
 * One pool per database URL per function instance. In production each URL is
 * the Supabase transaction pooler (port 6543) of that region's project; the
 * driver is server/platform/pgSql.ts.
 */
import { createPgSql, type PgSql } from './pgSql.js'
import { REGIONS, parseRegion, type Region } from '../../shared/regions.js'
import { AppError, type ExposableError } from '../http/errors.js'

export type { Region }
export type { Row, SqlInTransaction } from './pgSql.js'
export type Sql = PgSql

type Env = Record<string, string | undefined>

/** Build a `sql` client for a connection string. */
export function createSql(url: string): Sql {
  return createPgSql(url)
}

/** Thrown when PRIMARY_DATA_REGION is set to something that is not a region. */
export class InvalidPrimaryRegionError extends Error {
  constructor(value: string) {
    super(`PRIMARY_DATA_REGION='${value}' is not a data-residency region (expected one of ${REGIONS.join(', ')}).`)
    this.name = 'InvalidPrimaryRegionError'
  }
}

/** The region whose database is DATABASE_URL. Unset → 'us'; an unknown value is a configuration error. */
export function primaryRegion(env: Env = process.env): Region {
  const raw = (env.PRIMARY_DATA_REGION ?? '').trim().toLowerCase()
  if (!raw) return 'us'
  const r = parseRegion(raw)
  if (!r) throw new InvalidPrimaryRegionError(raw)
  return r
}

/** Env var holding a region's Postgres URL under the current PRIMARY_DATA_REGION. */
export function regionEnvVar(region: Region, env: Env = process.env): string {
  return region === primaryRegion(env) ? 'DATABASE_URL' : `DATABASE_URL_${region.toUpperCase()}`
}

/** Region stored on an org row / token → region for DB routing. Unknown or null → the primary region. */
export function orgRegion(value: unknown, env: Env = process.env): Region {
  return parseRegion(value) ?? primaryRegion(env)
}

/** Thrown when an org's residency region has no configured database. */
export class RegionNotConfiguredError extends Error implements ExposableError {
  readonly region: Region
  constructor(region: Region, envVar: string) {
    super(
      `Data-residency region '${region}' is not configured (${envVar} is unset). Refusing to fall back to another region.`,
    )
    this.name = 'RegionNotConfiguredError'
    this.region = region
  }
  toAppError(): AppError {
    return new AppError(503, 'region_unavailable', { log: this.message, details: { region: this.region } })
  }
}

/** True when the region's database URL is set. */
export function isRegionConfigured(region: Region, env: Env = process.env): boolean {
  return Boolean(env[regionEnvVar(region, env)])
}

/** Regions this deployment can store data in, primary first. */
export function configuredRegions(env: Env = process.env): Region[] {
  const primary = primaryRegion(env)
  return [primary, ...REGIONS.filter((r) => r !== primary && isRegionConfigured(r, env))]
}

const connections = new Map<string, Sql>()

/**
 * The SQL client for a data-residency region; no argument = the primary
 * region (DATABASE_URL, the control plane). Pools are keyed by URL, so two
 * regions that share a database share a pool.
 */
export function getDb(region?: Region): Sql {
  const r = region ?? primaryRegion()
  const envVar = regionEnvVar(r)
  const url = process.env[envVar]
  if (!url) {
    if (envVar === 'DATABASE_URL') throw new Error('DATABASE_URL not set')
    throw new RegionNotConfiguredError(r, envVar)
  }
  const cached = connections.get(url)
  if (cached) return cached
  const sql = createSql(url)
  connections.set(url, sql)
  return sql
}
