/**
 * Anomalies — query keys and hooks over lib/api/anomalies (rule scan,
 * triage status, suppress / restore) and lib/api/ai (persisted anomalies
 * with AI narratives). Suppress and restore refresh every scan on screen.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { anomaliesApi, type AnomalyScope, type AnomalyStatusValue } from '../../../lib/api/anomalies'
import { ai, type AiAnomalyListItem } from '../../../lib/api/ai'

export const anomalyKeys = {
  all: ['anomalies'] as const,
  scan: (scope: AnomalyScope, includeSuppressed: boolean, limit: number) =>
    ['anomalies', 'scan', scope, includeSuppressed, limit] as const,
  narration: () => ['anomalies', 'narration'] as const,
}

export function useAnomalyScan(
  scope: AnomalyScope,
  opts: { includeSuppressed: boolean; limit: number; enabled?: boolean },
) {
  return useQuery({
    queryKey: anomalyKeys.scan(scope, opts.includeSuppressed, opts.limit),
    queryFn: () => anomaliesApi.anomalyScan(scope, opts),
    enabled: opts.enabled ?? true,
  })
}

/** Saves one triage status; the page layers it over the scan's saved `triage_status` until the next scan. */
export function useUpdateAnomalyStatus() {
  return useMutation({
    mutationFn: ({ key, status, note }: { key: string; status: AnomalyStatusValue; note?: string }) =>
      anomaliesApi.updateAnomalyStatus(key, status, note),
  })
}

export function useSuppressAnomaly() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ assignmentId, type, reason }: { assignmentId: string; type: string; reason: string }) =>
      anomaliesApi.suppressAnomaly(assignmentId, type, reason),
    onSuccess: () => qc.invalidateQueries({ queryKey: anomalyKeys.all }),
  })
}

export function useRestoreAnomaly() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ assignmentId, type }: { assignmentId: string; type: string }) =>
      anomaliesApi.restoreAnomaly(assignmentId, type),
    onSuccess: () => qc.invalidateQueries({ queryKey: anomalyKeys.all }),
  })
}

export function useNarrationList() {
  return useQuery({
    queryKey: anomalyKeys.narration(),
    queryFn: async () => {
      const r = await ai.listAnomaliesForNarration()
      return Array.isArray(r.anomalies) ? r.anomalies : []
    },
  })
}

/** Generates (or regenerates) one narrative and writes it into the cached list. */
export function useNarrateAnomaly() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, regenerate }: { id: string; regenerate: boolean }) => ai.narrateAnomaly(id, regenerate),
    onSuccess: (r, { id }) => {
      qc.setQueryData<AiAnomalyListItem[]>(anomalyKeys.narration(), (rows) =>
        rows?.map((row) =>
          row.id === id ? { ...row, ai_narrative: r.narrative, ai_narrative_generated_at: r.generatedAt } : row,
        ),
      )
    },
  })
}
