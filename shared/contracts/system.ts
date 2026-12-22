/**
 * GET /api/health — the public deployment probe (api/health.ts). Booleans
 * and provider names only, never a secret. A degraded deployment answers 503
 * with the same body.
 */
import type { Region } from '../regions.js'

export type StorageProvider = 'supabase' | 'database'

/** Evidence files and published PDFs: Supabase Storage, or bytes kept in the database. */
export interface StorageHealth {
  /** False when only one of SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY is set. */
  configured: boolean
  provider: StorageProvider | null
}

/** Data residency: the primary region (DATABASE_URL) and every region with a database. */
export interface DataRegionsHealth {
  primary: Region
  configured: Region[]
}

export interface IntegrationHealth {
  configured: boolean
}

/**
 * AI on this deployment. `configured` is true when at least one model
 * provider has credentials; which provider an organisation uses is its own
 * setting (mainland organisations default to the OpenAI-compatible one).
 */
export interface AiHealth extends IntegrationHealth {
  /**
   * The configured provider: 'claude' (Anthropic), or 'openai_compatible'
   * when only the mainland provider is set up. With both, 'claude'.
   */
  provider: 'claude' | 'openai_compatible' | null
  /** Each provider on its own. */
  providers: { anthropic: boolean; openaiCompatible: boolean }
  /** False when the deployment-wide switch AI_ENABLED turns every AI feature off. */
  enabled: boolean
  /** True when public-demo visitors may use the read-only assistant (PUBLIC_DEMO_AI=on). */
  demoAssistant: boolean
}

export interface HealthIntegrations {
  email: IntegrationHealth & { provider: 'graph' | 'smtp' | 'resend' | null }
  sso: IntegrationHealth & { provider: 'workos' | null }
  ai: AiHealth
  realtime: IntegrationHealth & { provider: 'liveblocks' | null }
  sentry: IntegrationHealth
  euRegion: IntegrationHealth
  apacRegion: IntegrationHealth
  cnRegion: IntegrationHealth
  sms: IntegrationHealth
  storage: StorageHealth
}

export interface HealthDb {
  ok: boolean
  latencyMs?: number
  schemaVersion?: string | null
  error?: string
}

export interface HealthResponse {
  ok: boolean
  timestamp: string
  /** Short commit SHA, or 'dev'. */
  version: string
  /** Serverless region of this instance, or 'local'. */
  region: string
  db: HealthDb
  integrations: HealthIntegrations
  dataRegions: DataRegionsHealth
}
