/**
 * Persona home — server state over ./api (conventions: src/lib/queries/index.ts).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { errorCode } from '../../lib/http/client'
import { home as homeApi } from './api'

export const homeKeys = {
  all: ['home'] as const,
  payload: () => ['home', 'payload'] as const,
}

/** GET /api/dashboard/home. Refreshes keep the last payload on screen (stale-while-revalidate). */
export function useHome(enabled = true) {
  return useQuery({ queryKey: homeKeys.payload(), queryFn: () => homeApi.get(), enabled, staleTime: 30_000 })
}

export interface ChaseResult {
  sent: number
  tooSoon: number
  failed: number
}

/**
 * 催办 one owner: one reminder per overdue item (at most 20 per click). The
 * server allows one reminder per item per 24 h and answers 429
 * `chase_too_soon` otherwise — counted, not thrown.
 */
export function useChaseOwner() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (assignmentIds: string[]): Promise<ChaseResult> => {
      const r: ChaseResult = { sent: 0, tooSoon: 0, failed: 0 }
      for (const id of assignmentIds.slice(0, 20)) {
        try {
          await homeApi.chase(id)
          r.sent++
        } catch (e) {
          if (errorCode(e) === 'chase_too_soon') r.tooSoon++
          else r.failed++
        }
      }
      return r
    },
    onSuccess: (r) => {
      if (r.sent > 0) void qc.invalidateQueries({ queryKey: homeKeys.all })
    },
  })
}
