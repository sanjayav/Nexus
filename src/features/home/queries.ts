/**
 * Persona home — the writes of My Day (the shared read is `useHome` in src/lib/queries/home.ts).
 */
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { errorCode } from '../../lib/http/client'
import { home as homeApi } from '../../lib/api/home'
import { queryKeys } from '../../lib/queries'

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
      if (r.sent > 0) void qc.invalidateQueries({ queryKey: queryKeys.home.all })
    },
  })
}
