/**
 * Onboarding — query keys and hooks for the setup checklist (/setup), the
 * sidebar card and every setup step. Server state only: the checklist is
 * computed on the server (server/setup/state.ts) and every save returns the
 * fresh checklist, which is written straight into the cache.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { queryKeys } from '../../lib/queries'
import { orgApi, type OrgEntity } from '../../lib/api/org'
import { assignmentsApi } from '../../lib/api/assignments'
import { setupChecklist, type OrgProfile, type SetupChecklistState } from '../../lib/api/tenancy'

export const setupKeys = {
  all: queryKeys.setup.all,
  checklist: queryKeys.setup.checklist,
  questions: (frameworkId: string) => ['setup', 'questions', frameworkId] as const,
}

// ── Checklist ───────────────────────────────────────────────────────────────

export function useSetupChecklistQuery(enabled = true) {
  return useQuery({ queryKey: setupKeys.checklist(), queryFn: () => setupChecklist.get(), staleTime: 20_000, enabled })
}

/** Write a checklist returned by a save into the cache (every consumer re-renders). */
function usePublish() {
  const qc = useQueryClient()
  return (next: SetupChecklistState) => qc.setQueryData(setupKeys.checklist(), next)
}

/** Re-read the checklist after a change made through another endpoint. */
export function useRefreshSetup() {
  const qc = useQueryClient()
  return () => qc.invalidateQueries({ queryKey: setupKeys.checklist() })
}

export function useSaveProfile() {
  const publish = usePublish()
  return useMutation({
    mutationFn: (p: Omit<OrgProfile, 'country'>) => setupChecklist.saveProfile(p),
    onSuccess: publish,
  })
}

export function useSavePeriod() {
  const publish = usePublish()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (p: Parameters<typeof setupChecklist.savePeriod>[0]) => setupChecklist.savePeriod(p),
    onSuccess: async (next) => {
      publish(next)
      await Promise.all([
        qc.invalidateQueries({ queryKey: queryKeys.org.periods() }),
        qc.invalidateQueries({ queryKey: queryKeys.org.enabledFrameworks() }),
      ])
    },
  })
}

export function useConfirmRoles() {
  const publish = usePublish()
  return useMutation({ mutationFn: () => setupChecklist.confirmRoles(), onSuccess: publish })
}

export function useKickoff() {
  const publish = usePublish()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => setupChecklist.kickoff(),
    onSuccess: async (next) => {
      publish(next)
      await qc.invalidateQueries({ queryKey: queryKeys.assignments.all })
    },
  })
}

export function useSetupQuestions(frameworkId: string) {
  return useQuery({
    queryKey: setupKeys.questions(frameworkId),
    queryFn: () => setupChecklist.questions(frameworkId),
    enabled: Boolean(frameworkId),
    staleTime: 5 * 60_000,
  })
}

// ── Structure ───────────────────────────────────────────────────────────────

type EntityInput = Omit<OrgEntity, 'id' | 'createdAt'>

/** Entity writes refresh the shared entity list and the checklist. */
function useEntityMutation<V>(fn: (v: V) => Promise<unknown>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: queryKeys.org.entities() }),
        qc.invalidateQueries({ queryKey: setupKeys.checklist() }),
      ]),
  })
}

export const useAddEntity = () => useEntityMutation((v: EntityInput) => orgApi.addEntity(v))
export const useUpdateEntity = () =>
  useEntityMutation((v: { id: string; patch: Partial<EntityInput> }) => orgApi.updateEntity(v.id, v.patch))
export const useRemoveEntity = () => useEntityMutation((id: string) => orgApi.removeEntity(id))

// ── Assignments ─────────────────────────────────────────────────────────────

export function useBulkAssign() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: Parameters<typeof assignmentsApi.bulkAssign>[0]) => assignmentsApi.bulkAssign(input),
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: queryKeys.assignments.all }),
        qc.invalidateQueries({ queryKey: setupKeys.checklist() }),
      ]),
  })
}
