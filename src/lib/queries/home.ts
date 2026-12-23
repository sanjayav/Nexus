/**
 * The persona-home payload, shared: My Day renders it, the shell reads it for
 * the cycle spine and nav badges, My tasks for "is the report published", and
 * the review queue for report sections and signatures. One cache entry, one
 * request.
 */
import { useQuery } from '@tanstack/react-query'
import { home as homeApi } from '../api/home'
import { queryKeys } from './keys'

/** GET /api/dashboard/home. Refreshes keep the last payload on screen (stale-while-revalidate). */
export function useHome(enabled = true) {
  return useQuery({ queryKey: queryKeys.home.payload(), queryFn: () => homeApi.get(), enabled, staleTime: 30_000 })
}
