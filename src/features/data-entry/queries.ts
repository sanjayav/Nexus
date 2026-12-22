import { useCallback, useMemo } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { queryKeys, useEntities, useMembers, useMyAssignments, usePatchAssignmentCache } from '../../lib/queries'
import type { OrgEntity, OrgMember } from '../../lib/api/org'
import { dataEntryApi, type AssignmentPatch, type NexusQuestionnaireItem, type QuestionAssignment } from './api'
import { pickAssignment } from './entry/model'

export const dataEntryKeys = {
  all: ['data-entry'] as const,
  tree: (frameworkId: string) => ['data-entry', 'tree', frameworkId] as const,
}

/** The questionnaire changes with a release, not during a session. */
const TREE_STALE = 10 * 60_000

export function useQuestionTree(frameworkId: string | null) {
  return useQuery({
    queryKey: dataEntryKeys.tree(frameworkId ?? ''),
    queryFn: () => dataEntryApi.tree(frameworkId ?? 'gri'),
    enabled: frameworkId !== null,
    staleTime: TREE_STALE,
  })
}

/** One assignment write; the cache takes the server's row (or the patch when the server returns none). */
export function useUpdateAssignment() {
  const patchCache = usePatchAssignmentCache()
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: AssignmentPatch }) => dataEntryApi.updateAssignment(id, patch),
    onSuccess: (row, { id, patch }) => {
      patchCache(id, row ?? { ...patch, last_updated: new Date().toISOString() })
    },
  })
}

export interface BulkMoveResult {
  moved: number
  failed: number
  skipped: number
}

/** Move every eligible selected row to `to`; counts what actually moved. */
export function useBulkMove() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({
      rows,
      to,
      total,
    }: {
      rows: QuestionAssignment[]
      to: QuestionAssignment['status']
      total: number
    }): Promise<BulkMoveResult> => {
      let moved = 0
      let failed = 0
      for (const row of rows) {
        try {
          await dataEntryApi.updateAssignment(row.id, { status: to })
          moved += 1
        } catch {
          failed += 1
        }
      }
      // `skipped` = selected rows that were not eligible for the move.
      return { moved, failed, skipped: total - moved - failed }
    },
    onSettled: () => qc.invalidateQueries({ queryKey: queryKeys.assignments.all }),
  })
}

export type EntryContext =
  | { kind: 'loading' }
  | { kind: 'error'; error: unknown; retry: () => void }
  /** The organisation has no questionnaire yet (setup not finished). */
  | { kind: 'empty'; retry: () => void }
  | { kind: 'notfound' }
  | {
      kind: 'ready'
      item: NexusQuestionnaireItem
      assignment: QuestionAssignment | null
      entities: OrgEntity[]
      members: OrgMember[]
    }

/**
 * Everything /data/entry/:questionId needs: the caller's assignment for the
 * question (from the shared My Tasks cache), the questionnaire item (its
 * framework's tree, falling back to GRI) and the org's entities and members.
 * A failed assignments, entities or members read degrades to "none" — the
 * contributor can still see the question; a failed tree is an error.
 */
export function useEntryContext(questionId: string, assignmentParam: string | null): EntryContext {
  const mine = useMyAssignments()
  const entities = useEntities()
  const members = useMembers()

  const assignment = useMemo(
    () => (mine.data ? pickAssignment(mine.data, questionId, assignmentParam) : null),
    [mine.data, questionId, assignmentParam],
  )
  const primaryFw = mine.isPending ? null : (assignment?.framework_id ?? 'gri')
  const primary = useQuestionTree(primaryFw)
  const primaryItem = primary.data?.find((q) => q.id === questionId)
  const needsFallback = primary.isSuccess && !primaryItem && primaryFw !== 'gri'
  const fallback = useQuestionTree(needsFallback ? 'gri' : null)

  const { refetch: refetchPrimary } = primary
  const retry = useCallback(() => void refetchPrimary(), [refetchPrimary])

  if (mine.isPending || primary.isPending || entities.isPending || members.isPending) return { kind: 'loading' }
  if (primary.isError) return { kind: 'error', error: primary.error, retry }
  if (needsFallback && fallback.isPending) return { kind: 'loading' }
  if (needsFallback && fallback.isError)
    return { kind: 'error', error: fallback.error, retry: () => void fallback.refetch() }

  const tree = needsFallback ? (fallback.data ?? []) : primary.data
  const item = primaryItem ?? tree.find((q) => q.id === questionId)
  if (tree.length === 0) return { kind: 'empty', retry }
  if (!item) return { kind: 'notfound' }
  return { kind: 'ready', item, assignment, entities: entities.data ?? [], members: members.data ?? [] }
}
