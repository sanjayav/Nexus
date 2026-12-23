import { QueryClient } from '@tanstack/react-query'
import i18n from '../../i18n'
import { ApiError } from '../http/client'

/** Never retry a refused request (4xx) — only transient failures, once. */
export function shouldRetry(failureCount: number, error: unknown): boolean {
  if (error instanceof ApiError && error.status >= 400 && error.status < 500) return false
  return failureCount < 1
}

/**
 * Defaults for every query (see src/lib/queries/index.ts for the conventions):
 *   staleTime 30 s   — navigating between pages reuses fresh data instead of refetching
 *   gcTime 10 min    — unused data is dropped after ten minutes
 *   retry            — never on 4xx; one retry otherwise (the HTTP client already
 *                      retried network blips and 502/503/504 for GETs)
 *   refetchOnWindowFocus — on for light shared data; heavy views opt out with
 *                      `heavyQuery` (below)
 *   mutations        — never retried (writes are not idempotent)
 */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        gcTime: 10 * 60_000,
        retry: shouldRetry,
        refetchOnWindowFocus: true,
      },
      mutations: { retry: false },
    },
  })
}

/** The app's one QueryClient (mounted in main.tsx, cleared on sign-out). */
export const queryClient = createQueryClient()

/**
 * Some answers are written by the server in the request's language (the home
 * summary, deadlines, anomaly headlines, role labels). When the language on
 * screen changes, everything on screen is fetched again in the new language,
 * so no page keeps text from the old one. Cached data stays visible until the
 * new answer arrives; the first event (the initial language) changes nothing.
 */
const base = (lng: string) => (lng.startsWith('zh') ? 'zh' : 'en')
let shownLanguage: string | null = i18n.language ? base(i18n.language) : null
i18n.on('languageChanged', (lng) => {
  const next = base(lng)
  const changed = shownLanguage !== null && shownLanguage !== next
  shownLanguage = next
  if (changed) void queryClient.invalidateQueries()
})

/** Options for heavy views (big tables, analytics): no refetch on window focus, fresh for five minutes. */
export const heavyQuery = { refetchOnWindowFocus: false, staleTime: 5 * 60_000 } as const
