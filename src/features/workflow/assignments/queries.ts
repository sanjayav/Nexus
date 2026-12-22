/**
 * Assignment manager — query keys and hooks. The assignment list, entities
 * and members come from the shared org cache (src/lib/queries); this module
 * adds the framework questionnaire and every write the page makes. Each
 * write invalidates the whole `assignments` domain (list + My tasks).
 */
import { useMemo } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { nexus } from '../../../lib/api/collection'
import { assignmentsApi, type QuestionAssignment } from '../../../lib/api/assignments'
import { heavyQuery } from '../../../lib/queries/client'
import { queryKeys, useAssignments, useEntities, useMembers } from '../../../lib/queries'

export const questionnaireKeys = {
  all: ['questionnaire'] as const,
  tree: (frameworkId: string) => ['questionnaire', 'tree', frameworkId] as const,
}

/** The framework's questionnaire (one row per year × entity × breakdown). */
export function useQuestionnaire(frameworkId: string) {
  return useQuery({
    queryKey: questionnaireKeys.tree(frameworkId),
    queryFn: () => nexus.tree(frameworkId),
    ...heavyQuery,
  })
}

/**
 * Everything the page renders. The questionnaire does not gate the page: it
 * only feeds coverage and the pickers, which say so when it is unavailable.
 */
export function useAssignmentData(frameworkId: string) {
  const assignments = useAssignments()
  const entities = useEntities()
  const members = useMembers()
  const questionnaire = useQuestionnaire(frameworkId)

  const rows = useMemo(
    () => (assignments.data ?? []).filter((a) => a.framework_id === frameworkId),
    [assignments.data, frameworkId],
  )
  const ready = assignments.data !== undefined && entities.data !== undefined && members.data !== undefined
  return {
    ready,
    loading: assignments.isPending || entities.isPending || members.isPending,
    error: assignments.error ?? entities.error ?? members.error,
    retry: () => {
      void assignments.refetch()
      void entities.refetch()
      void members.refetch()
      void questionnaire.refetch()
    },
    assignments: rows,
    entities: entities.data ?? [],
    members: members.data ?? [],
    questions: questionnaire.data ?? null,
    questionsLoading: questionnaire.isPending,
    questionsError: questionnaire.error,
  }
}

function useInvalidateAssignments() {
  const qc = useQueryClient()
  return () => qc.invalidateQueries({ queryKey: queryKeys.assignments.all })
}

/**
 * A new assignment. `due_date` is left out (not null) to let the server use
 * the reporting period's data cut-off; null would mean "no deadline".
 */
export type NewAssignment = Omit<Parameters<typeof assignmentsApi.addAssignment>[0], 'due_date'> & { due_date?: string }

export function useCreateAssignment() {
  const qc = useQueryClient()
  const invalidate = useInvalidateAssignments()
  return useMutation({
    mutationFn: (input: NewAssignment) =>
      // An absent due_date is dropped by JSON.stringify, which is what the server expects.
      assignmentsApi.addAssignment(input as Parameters<typeof assignmentsApi.addAssignment>[0]),
    onSuccess: (created) => {
      qc.setQueryData<QuestionAssignment[]>(queryKeys.assignments.list(), (prev) => (prev ? [created, ...prev] : prev))
      return invalidate()
    },
  })
}

export interface RoutingPatch {
  due_date?: string | null
  reviewerId?: string | null
  approverId?: string | null
  owningDepartment?: string | null
}

/** Deadline and review routing of one assignment (needs admin.assignments). */
export function useUpdateRouting() {
  const qc = useQueryClient()
  const invalidate = useInvalidateAssignments()
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: RoutingPatch }) => assignmentsApi.updateAssignment(id, patch),
    onSuccess: (updated) => {
      if (updated) {
        qc.setQueryData<QuestionAssignment[]>(queryKeys.assignments.list(), (prev) =>
          prev?.map((a) => (a.id === updated.id ? updated : a)),
        )
      }
      return invalidate()
    },
  })
}

/** Outcome of a write fanned out over several assignments. */
export interface ManyResult {
  ok: string[]
  failed: number
  firstError: unknown
}

async function settleMany(ids: string[], run: (id: string) => Promise<unknown>): Promise<ManyResult> {
  const results = await Promise.allSettled(ids.map(run))
  const ok = ids.filter((_, i) => results[i]?.status === 'fulfilled')
  const rejected = results.find((r): r is PromiseRejectedResult => r.status === 'rejected')
  return { ok, failed: ids.length - ok.length, firstError: rejected?.reason ?? null }
}

export function useSetDueDates() {
  const invalidate = useInvalidateAssignments()
  return useMutation({
    mutationFn: ({ ids, due }: { ids: string[]; due: string | null }) =>
      settleMany(ids, (id) => assignmentsApi.updateAssignment(id, { due_date: due })),
    onSettled: () => invalidate(),
  })
}

export function useRemoveAssignments() {
  const qc = useQueryClient()
  const invalidate = useInvalidateAssignments()
  return useMutation({
    mutationFn: (ids: string[]) => settleMany(ids, (id) => assignmentsApi.removeAssignment(id)),
    onSuccess: ({ ok }) => {
      const gone = new Set(ok)
      qc.setQueryData<QuestionAssignment[]>(queryKeys.assignments.list(), (prev) =>
        prev?.filter((a) => !gone.has(a.id)),
      )
    },
    onSettled: () => invalidate(),
  })
}

export function useBulkAssign() {
  const invalidate = useInvalidateAssignments()
  return useMutation({
    mutationFn: (input: Parameters<typeof assignmentsApi.bulkAssign>[0]) => assignmentsApi.bulkAssign(input),
    onSuccess: () => invalidate(),
  })
}

/** 催办 — the server reminds whoever is holding the item up (at most once per 24 h). */
export function useChaseAssignment() {
  return useMutation({
    mutationFn: ({ id, note }: { id: string; note?: string }) => assignmentsApi.chaseAssignment(id, note),
  })
}
