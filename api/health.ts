import type { VercelRequest, VercelResponse } from '@vercel/node'
import { cors } from './_auth.js'
import { getDb } from './_db.js'
import { smsConfigured } from './_sms.js'

/**
 * Public health probe. No auth — operators and sales need to see at a glance
 * whether the deployment is wired up. We deliberately expose only booleans
 * for integration configuration (never the secret values themselves).
 *
 * Returns 200 unless BOTH the DB probe fails AND ok=false (in which case 503).
 * Operators want the rest of the data even if Postgres is down.
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  cors(res, req)
  if (req.method === 'OPTIONS') return res.status(204).end()
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' })

  const timestamp = new Date().toISOString()
  const version = process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? 'dev'
  const region = process.env.VERCEL_REGION ?? 'local'

  // --- DB probe ---
  let dbOk = false
  let dbLatency: number | undefined
  let dbError: string | undefined
  let schemaVersion: string | null = null
  const t0 = Date.now()
  try {
    const sql = getDb()
    await sql`SELECT 1 as ping`
    dbOk = true
    dbLatency = Date.now() - t0
    // Latest applied migration (db/migrations, applied by `npm run db:migrate`
    // in CI before deploy). Replaces the old POST /api/setup schema builder.
    try {
      const v = await sql`SELECT max(version) AS v FROM schema_migrations` as Array<{ v: string | null }>
      schemaVersion = v[0]?.v ?? null
    } catch { schemaVersion = null }
  } catch (err) {
    // Don't echo driver messages (hosts, users) on a public endpoint.
    dbError = err instanceof Error && /DATABASE_URL/.test(err.message) ? 'DATABASE_URL not set' : 'Database unreachable'
  }

  // --- Integration probes (config-only, never secret values) ---
  const integrations = {
    email: {
      configured: Boolean(process.env.RESEND_API_KEY),
      provider: process.env.RESEND_API_KEY ? ('resend' as const) : null,
    },
    sso: {
      configured: Boolean(process.env.WORKOS_API_KEY && process.env.WORKOS_CLIENT_ID),
      provider: process.env.WORKOS_API_KEY ? ('workos' as const) : null,
    },
    ai: {
      configured: Boolean(process.env.ANTHROPIC_API_KEY),
      provider: process.env.ANTHROPIC_API_KEY ? ('claude' as const) : null,
    },
    realtime: {
      configured: Boolean(process.env.LIVEBLOCKS_SECRET_KEY),
      provider: process.env.LIVEBLOCKS_SECRET_KEY ? ('liveblocks' as const) : null,
    },
    sentry: {
      configured: Boolean(process.env.SENTRY_DSN || process.env.VITE_SENTRY_DSN),
    },
    euRegion: {
      configured: Boolean(process.env.DATABASE_URL_EU),
    },
    apacRegion: {
      configured: Boolean(process.env.DATABASE_URL_APAC),
    },
    // Mainland China (Alibaba Cloud Shanghai). Unset → cn orgs fail closed.
    cnRegion: {
      configured: Boolean(process.env.DATABASE_URL_CN),
    },
    // Mainland SMS provider for phone sign-in (api/auth/otp.ts).
    sms: {
      configured: smsConfigured(),
    },
  }

  const ok = dbOk
  const body = {
    ok,
    timestamp,
    version,
    region,
    db: dbOk
      ? { ok: true, latencyMs: dbLatency, schemaVersion }
      : { ok: false, error: dbError ?? 'Unknown DB error' },
    integrations,
  }

  // Only 503 when both ok=false AND DB is down. (Currently those are the same
  // signal, but the spec calls this out so future probes can roll up here.)
  if (!ok && !dbOk) return res.status(503).json(body)
  return res.status(200).json(body)
}
