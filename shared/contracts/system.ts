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

export interface HealthIntegrations {
  email: IntegrationHealth & { provider: 'graph' | 'smtp' | 'resend' | null }
  sso: IntegrationHealth & { provider: 'workos' | null }
  ai: IntegrationHealth & { provider: 'claude' | null }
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
