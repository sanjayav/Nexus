/**
 * Data layer — TanStack Query on top of the one HTTP client.
 *
 * ── Layers ──────────────────────────────────────────────────────────────────
 *   src/lib/http/client.ts      request() / ApiError / downloadFile — the ONLY fetch
 *   src/lib/session/            token storage (session.ts) + AuthProvider/useAuth
 *   src/lib/api/<domain>.ts     typed endpoint functions used by 2+ features
 *   src/features/<x>/api.ts     typed endpoint functions used by one feature
 *   src/features/<x>/queries.ts query keys + useQuery/useMutation hooks of that feature
 *   src/lib/queries/            client, key factory, shared org-wide hooks (this folder)
 *
 * ── Rules ───────────────────────────────────────────────────────────────────
 *  1. Pages never call fetch/request directly and never hand-roll
 *     loading/error state: they call a hook from `queries.ts` and render
 *     <StateBoundary> (src/ui/StateBoundary) with its states.
 *  2. Query keys come from a factory (`queryKeys` here; `<x>Keys` in a
 *     feature's queries.ts), shaped `[domain, …specifics]`. No inline arrays.
 *  3. Org-wide data is shared: useEntities, useMembers, useAssignments,
 *     useMyAssignments, usePeriods, useEnabledFrameworks, useOrgSettings,
 *     useOrgMarket, useOrgBrand, useActiveReportingYear (./org), the
 *     persona-home payload useHome (./home) and the session payload via
 *     useAuth(). Never refetch these per page.
 *  4. After a write, invalidate exactly the keys it changed
 *     (`qc.invalidateQueries({ queryKey: … })`) — or `setQueryData` with the
 *     server's response when it returns the new row.
 *  5. Errors are ApiError: branch on `err.code`, show `err.message`
 *     (already localised). 4xx are never retried (client.ts `shouldRetry`).
 *  6. Heavy views (big tables, analytics) spread `heavyQuery` (./client)
 *     into their options: no refetch on window focus, five minutes fresh
 *     (useAssignments does).
 *  7. Mutations show feedback with `notify` (src/ui/toast) — success and
 *     failure — and disable their trigger while `isPending`.
 *
 * ── Page pattern (copy this; exemplar: src/features/admin/ScimTokens.tsx) ──
 *
 *   // features/<x>/queries.ts
 *   export const thingKeys = { all: ['things'] as const, list: () => ['things', 'list'] as const }
 *   export function useThings() {
 *     return useQuery({ queryKey: thingKeys.list(), queryFn: () => thingsApi.list() })
 *   }
 *   export function useCreateThing() {
 *     const qc = useQueryClient()
 *     return useMutation({
 *       mutationFn: thingsApi.create,
 *       onSuccess: () => qc.invalidateQueries({ queryKey: thingKeys.all }),
 *     })
 *   }
 *
 *   // features/<x>/ThingsPage.tsx
 *   const things = useThings()
 *   <StateBoundary
 *     loading={things.isPending}
 *     error={things.error}
 *     onRetry={() => void things.refetch()}
 *     empty={things.data?.length === 0}
 *     emptyState={{ title: t('things.empty.title') }}
 *   >
 *     {() => <ThingTable rows={things.data!} />}
 *   </StateBoundary>
 */
export { queryClient } from './client'
export { queryKeys } from './keys'
export * from './org'
export * from './directory'
export * from './notifications'
export * from './home'
