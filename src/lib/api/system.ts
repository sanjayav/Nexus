/** Deployment health and integration status (public GET /api/health). */
import type { HealthResponse } from '../../../shared/contracts/system'
import { isApiError, request } from '../http/client'

/**
 * The response shape is the server's contract (shared/contracts/system.ts,
 * served by api/health.ts): integrations incl. storage, and data regions.
 */
export type {
  HealthResponse,
  HealthIntegrations,
  StorageHealth,
  DataRegionsHealth,
} from '../../../shared/contracts/system'
/** A data-residency region (us · eu · apac · cn). */
export type { Region as DataRegion } from '../../../shared/regions'

export const system = {
  /** Public health probe. A degraded deployment answers 503 with the same body. */
  health: async (): Promise<HealthResponse> => {
    try {
      return await request<HealthResponse>('/health', { auth: false, retries: 0 })
    } catch (e) {
      if (isApiError(e) && e.status === 503 && 'db' in e.details) return e.details as unknown as HealthResponse
      throw e
    }
  },
}
