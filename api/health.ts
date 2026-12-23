import { defineRoute, reply } from '../server/http/route.js'
import { configuredRegions, isRegionConfigured, primaryRegion } from '../server/platform/db.js'
import { probeDatabase } from '../server/platform/health.js'
import { smsConfigured } from '../server/notify/sms.js'
import { emailProvider } from '../server/notify/email.js'
import { storageMode } from '../server/platform/storage.js'
import { aiDeploymentStatus } from '../server/ai/llm.js'
import type { HealthDb, HealthResponse, StorageHealth } from '../shared/contracts/system.js'

function storageHealth(): StorageHealth {
  try {
    const mode = storageMode()
    return { configured: true, provider: mode }
  } catch {
    // Half-configured (only one of SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY).
    return { configured: false, provider: null }
  }
}

/**
 * Public health probe. No auth — operators and sales need to see at a glance
 * whether the deployment is wired up. We deliberately expose only booleans
 * for integration configuration (never the secret values themselves).
 *
 * Returns 200 unless BOTH the DB probe fails AND ok=false (in which case 503).
 * Operators want the rest of the data even if Postgres is down.
 */
export default defineRoute({ auth: 'public', methods: ['GET'], handler: () => probe() })

async function probe(): Promise<HealthResponse | ReturnType<typeof reply>> {
  const timestamp = new Date().toISOString()
  const version = process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? 'dev'
  const region = process.env.VERCEL_REGION ?? 'local'

  // --- DB probe (latest applied migration = db/migrations, applied in CI before deploy) ---
  const dbProbe = await probeDatabase()
  const dbOk = dbProbe.ok

  // --- Integration probes (config-only, never secret values) ---
  const mail = emailProvider()
  const ai = aiDeploymentStatus()
  const integrations: HealthResponse['integrations'] = {
    email: {
      configured: mail !== 'log',
      provider: mail === 'log' ? null : mail,
    },
    sso: {
      configured: Boolean(process.env.WORKOS_API_KEY && process.env.WORKOS_CLIENT_ID),
      provider: process.env.WORKOS_API_KEY ? ('workos' as const) : null,
    },
    // Either model provider counts: mainland organisations run on the OpenAI-compatible one.
    ai: {
      configured: ai.anthropic || ai.openaiCompatible,
      provider: ai.anthropic ? 'claude' : ai.openaiCompatible ? 'openai_compatible' : null,
      providers: { anthropic: ai.anthropic, openaiCompatible: ai.openaiCompatible },
      enabled: ai.enabled,
      demoAssistant: ai.demoAssistant,
    },
    realtime: {
      configured: Boolean(process.env.LIVEBLOCKS_SECRET_KEY),
      provider: process.env.LIVEBLOCKS_SECRET_KEY ? ('liveblocks' as const) : null,
    },
    sentry: {
      configured: Boolean(process.env.SENTRY_DSN || process.env.VITE_SENTRY_DSN),
    },
    euRegion: {
      configured: isRegionConfigured('eu'),
    },
    apacRegion: {
      configured: isRegionConfigured('apac'),
    },
    // Mainland China (Alibaba Cloud Shanghai). Unset → cn orgs fail closed.
    cnRegion: {
      configured: isRegionConfigured('cn'),
    },
    // Mainland SMS provider for phone sign-in (api/auth/otp.ts).
    sms: {
      configured: smsConfigured(),
    },
    // Evidence and published PDFs: Supabase Storage, or bytes in the database.
    storage: storageHealth(),
  }

  const ok = dbOk
  const db: HealthDb = dbOk
    ? { ok: true, latencyMs: dbProbe.latencyMs, schemaVersion: dbProbe.schemaVersion }
    : { ok: false, error: dbProbe.error }
  const body: HealthResponse = {
    ok,
    timestamp,
    version,
    region,
    db,
    integrations,
    // Data residency: DATABASE_URL holds the primary region (PRIMARY_DATA_REGION).
    dataRegions: { primary: primaryRegion(), configured: configuredRegions() },
  }

  // Only 503 when both ok=false AND DB is down. (Currently those are the same
  // signal, but the spec calls this out so future probes can roll up here.)
  if (!ok && !dbOk) return reply(503, body)
  return body
}
