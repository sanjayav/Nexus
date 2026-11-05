import type { VercelRequest, VercelResponse } from '@vercel/node'
import { getDb } from './_db.js'

/**
 * Lightweight DB-backed token bucket. Use on sensitive endpoints (auth,
 * AI spend, import-heavy paths) where cross-instance correctness matters —
 * Vercel functions are stateless per cold-start, so in-process counters
 * would let an attacker walk around the limit by hammering many instances.
 *
 * Failure mode defaults to FAIL-OPEN (log + allow) so a storage blip doesn't
 * take down AI / import paths. Auth endpoints pass `failClosed: true`: when
 * the limiter can't count, a password guess is refused (503), not allowed.
 */
export interface RateLimit {
  /** Caller-supplied identifier, e.g. "login:1.2.3.4" or "ai:<orgId>". */
  key: string
  /** Window length, in seconds. The bucket key is the window start, so
   *  two contiguous windows can fire (max * 2) requests in 2 * windowSeconds. */
  windowSeconds: number
  /** Maximum requests allowed per window. */
  max: number
  /** Deny (503) instead of allow when the counter store is unavailable. Use on auth routes. */
  failClosed?: boolean
}

/**
 * Returns `true` if the request is allowed. Sets `X-RateLimit-*` headers on
 * the response. On block, sends 429 with `retryAfter` and returns `false` —
 * caller must `if (!ok) return`.
 */
export async function checkRateLimit(
  _req: VercelRequest,
  res: VercelResponse,
  limit: RateLimit,
): Promise<boolean> {
  const sql = getDb()
  const windowStart = new Date(
    Math.floor(Date.now() / (limit.windowSeconds * 1000)) * limit.windowSeconds * 1000
  )
  try {
    const rows = (await sql`
      INSERT INTO rate_limit_buckets (key, window_start, count)
      VALUES (${limit.key}, ${windowStart.toISOString()}, 1)
      ON CONFLICT (key) DO UPDATE SET
        count = CASE
                  WHEN rate_limit_buckets.window_start = ${windowStart.toISOString()}
                  THEN rate_limit_buckets.count + 1
                  ELSE 1
                END,
        window_start = ${windowStart.toISOString()},
        updated_at = now()
      RETURNING count
    `) as Array<{ count: number }>
    const count = rows[0]?.count ?? 1
    res.setHeader('X-RateLimit-Limit', String(limit.max))
    res.setHeader('X-RateLimit-Remaining', String(Math.max(0, limit.max - count)))
    if (count > limit.max) {
      res.setHeader('Retry-After', String(limit.windowSeconds))
      res.status(429).json({ error: 'Too many requests', retryAfter: limit.windowSeconds })
      return false
    }
    return true
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error(`[rateLimit] DB unavailable, ${limit.failClosed ? 'denying' : 'allowing'} request:`, err instanceof Error ? err.message : err)
    if (limit.failClosed) {
      res.status(503).json({ error: 'Temporarily unavailable, try again shortly' })
      return false
    }
    return true
  }
}

/**
 * Which proxy headers to trust for the client IP (NEXUS_TRUSTED_PROXY):
 *   'vercel'  — Vercel's edge overwrites x-forwarded-for / sets x-real-ip, so
 *               they are trustworthy. Default when running on Vercel (VERCEL=1).
 *   '<n>'     — n trusted reverse proxies in front of us: take the n-th address
 *               from the RIGHT of x-forwarded-for (entries left of that are
 *               client-controlled).
 *   'none'    — default elsewhere: ignore all forwarding headers, use the
 *               socket peer address. A client-supplied X-Forwarded-For can then
 *               never pick its own rate-limit bucket.
 */
export function trustedProxyMode(env: Record<string, string | undefined> = process.env): 'vercel' | 'none' | number {
  const raw = (env.NEXUS_TRUSTED_PROXY ?? '').trim().toLowerCase()
  if (raw === 'vercel') return 'vercel'
  if (raw === 'none' || raw === 'false' || raw === '0') return 'none'
  if (/^[1-9]\d*$/.test(raw)) return Number(raw)
  return env.VERCEL === '1' ? 'vercel' : 'none'
}

type IpReq = { headers: Record<string, string | string[] | undefined>; socket?: { remoteAddress?: string | null } | null }

export function clientIp(req: VercelRequest | IpReq, env: Record<string, string | undefined> = process.env): string {
  const mode = trustedProxyMode(env)
  const header = (name: string): string | undefined => {
    const v = req.headers[name]
    return Array.isArray(v) ? v.join(',') : v
  }
  const peer = (req as IpReq).socket?.remoteAddress || 'unknown'
  if (mode === 'none') return peer
  if (mode === 'vercel') {
    const real = header('x-real-ip')?.trim()
    if (real) return real
    const first = header('x-forwarded-for')?.split(',')[0]?.trim()
    return first || peer
  }
  const hops = (header('x-forwarded-for') ?? '').split(',').map(s => s.trim()).filter(Boolean)
  // With n trusted proxies, the last n entries were appended by them; the one
  // before is the address the first trusted proxy saw.
  const idx = hops.length - mode
  return idx >= 0 && hops[idx] ? hops[idx] : peer
}
