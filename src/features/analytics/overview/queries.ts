/**
 * Analytics overview — the one feature-specific read: the historical value
 * of each approved figure (one cached request per indicator, shared with
 * the data-entry historical panel's endpoint).
 */
import { useQueries } from '@tanstack/react-query'
import { assignmentsApi } from '../../../lib/api/assignments'
import { heavyQuery } from '../../../lib/queries/client'
import type { Hist } from './model'

export const overviewKeys = {
  historical: (questionId: string) => ['assignments', 'historical', questionId] as const,
}

/** Historical values per question id; a failed lookup counts as "no baseline". */
export function useHistoricals(questionIds: string[]): { byQuestion: Map<string, Hist>; loading: boolean } {
  return useQueries({
    queries: [...new Set(questionIds)].map((id) => ({
      queryKey: overviewKeys.historical(id),
      queryFn: () => assignmentsApi.historical(id),
      ...heavyQuery,
    })),
    combine: (results) => {
      const ids = [...new Set(questionIds)]
      const byQuestion = new Map<string, Hist>()
      results.forEach((r, i) => byQuestion.set(ids[i], r.data ?? []))
      return { byQuestion, loading: results.some((r) => r.isPending) }
    },
  })
}
