/**
 * DB-backed fixed-window rate limiter (table rate_limit_buckets). Serverless
 * instances share nothing in memory, so counting happens in Postgres.
 *
 * Failure mode is per limit: FAIL-OPEN by default (a counter blip must not take
 * AI / import paths down), FAIL-CLOSED for authentication (`failClosed: true`):
 * when the store cannot count, a password guess is refused, not allowed.
 */
import { getDb, type Sql } from './db.js'
import { log } from '../http/log.js'

export interface RateLimit {
  /** Bucket identifier, e.g. `login:ip:1.2.3.4` or `ai:<orgId>`. */
  key: string
  /** Window length in seconds (fixed windows: a burst across a boundary may reach 2 × max). */
  windowSeconds: number
  /** Requests allowed per window. */
  max: number
  /** Deny when the counter store is unavailable. Use on auth routes. */
  failClosed?: boolean
}

export type RateLimitOutcome =
  | { allowed: true; remaining: number; limit: number }
  | { allowed: false; reason: 'limited'; retryAfter: number; limit: number }
  | { allowed: false; reason: 'store_unavailable' }

/** Count one request against `limit` and say whether it may proceed. Never throws. */
export async function consumeRateLimit(limit: RateLimit, sql: Sql = getDb()): Promise<RateLimitOutcome> {
  const windowStart = new Date(
    Math.floor(Date.now() / (limit.windowSeconds * 1000)) * limit.windowSeconds * 1000,
  ).toISOString()
  try {
    const rows = (await sql`
      INSERT INTO rate_limit_buckets (key, window_start, count)
      VALUES (${limit.key}, ${windowStart}, 1)
      ON CONFLICT (key) DO UPDATE SET
        count = CASE WHEN rate_limit_buckets.window_start = ${windowStart} THEN rate_limit_buckets.count + 1 ELSE 1 END,
        window_start = ${windowStart},
        updated_at = now()
      RETURNING count
    `) as Array<{ count: number }>
    const count = rows.at(0)?.count ?? 1
    if (count > limit.max)
      return { allowed: false, reason: 'limited', retryAfter: limit.windowSeconds, limit: limit.max }
    return { allowed: true, remaining: Math.max(0, limit.max - count), limit: limit.max }
  } catch (err) {
    log.error('rate limit store unavailable', {
      key: limit.key.split(':')[0],
      failClosed: Boolean(limit.failClosed),
      err,
    })
    return limit.failClosed
      ? { allowed: false, reason: 'store_unavailable' }
      : { allowed: true, remaining: limit.max, limit: limit.max }
  }
}
