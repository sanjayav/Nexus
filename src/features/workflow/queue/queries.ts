/**
 * Review / approval queues — server state. The assignment list and entities
 * are the shared org caches (src/lib/queries); the anomaly scan and the
 * prior-year value are queue-local queries.
 */
import { useMemo } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { anomaliesApi, type Anomaly } from '../../../lib/api/anomalies'
import { assignmentsApi, type QuestionAssignment } from '../../../lib/api/assignments'
import { queryKeys, useAssignments, useEntities } from '../../../lib/queries'
import { canDecide, KIND_META, type QueueKind } from './kinds'

export const queueKeys = {
  all: ['workflow-queue'] as const,
  anomalies: () => ['workflow-queue', 'anomalies'] as const,
  prior: (questionId: string) => ['workflow-queue', 'prior', questionId] as const,
}

/** Anomaly-scan findings in the caller's scope, by assignment id. A failed scan is not fatal: no flags. */
export function useAnomalyFlags() {
  return useQuery({
    queryKey: queueKeys.anomalies(),
    queryFn: async () => {
      const res = await anomaliesApi.anomalyScan('role', { limit: 500 })
      const byAssignment = new Map<string, Anomaly[]>()
      for (const a of res.anomalies) {
        const list = byAssignment.get(a.assignment_id) ?? []
        list.push(a)
        byAssignment.set(a.assignment_id, list)
      }
      return byAssignment
    },
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  })
}

export interface PriorValue {
  year: number
  value: number
}

/** Last reported value for a question (shared by the figure headline and the checks). */
export function usePriorValue(questionId: string) {
  return useQuery({
    queryKey: queueKeys.prior(questionId),
    queryFn: async (): Promise<PriorValue | null> => {
      const rows = await assignmentsApi.historical(questionId)
      if (rows.length === 0) return null
      const latest = [...rows].sort((x, y) => y.year - x.year)[0]
      return { year: latest.year, value: latest.value }
    },
    staleTime: 60_000,
  })
}

export interface QueueData {
  /** Assignments of the active framework (what the ledger counts). */
  inFramework: QuestionAssignment[]
  /** What the caller may decide now, oldest first. */
  queue: QuestionAssignment[]
  /** In this stage but decided by someone else (four-eyes: you prepared it, or another person is named). */
  heldBack: number
  entityName: (id: string) => string
  flags: Map<string, Anomaly[]>
  /** Items the caller may decide in OTHER frameworks, largest first (the queue shows one framework at a time). */
  elsewhere: Array<{ frameworkId: string; count: number }>
}

/** `frameworkId` null = every framework (the "All frameworks" scope). */
export function useQueueData(kind: QueueKind, frameworkId: string | null) {
  const assignments = useAssignments()
  const entities = useEntities()
  const anomalies = useAnomalyFlags()
  const meta = KIND_META[kind]

  const data = useMemo<QueueData | undefined>(() => {
    if (!assignments.data) return undefined
    const inFramework = frameworkId ? assignments.data.filter((a) => a.framework_id === frameworkId) : assignments.data
    const atStage = inFramework.filter((a) => a.status === meta.inputStatus)
    const stamp = (a: QuestionAssignment) =>
      Date.parse((kind === 'review' ? a.submitted_at : a.reviewed_at) ?? a.last_updated ?? '') || 0
    const queue = atStage.filter((a) => canDecide(a, kind)).sort((x, y) => stamp(x) - stamp(y))
    const names = new Map((entities.data ?? []).map((e) => [e.id, e.name]))
    const other = new Map<string, number>()
    for (const a of assignments.data) {
      if (frameworkId && a.framework_id !== frameworkId && a.status === meta.inputStatus && canDecide(a, kind))
        other.set(a.framework_id, (other.get(a.framework_id) ?? 0) + 1)
    }
    return {
      inFramework,
      queue,
      heldBack: atStage.length - queue.length,
      entityName: (id: string) => names.get(id) ?? id,
      flags: anomalies.data ?? new Map<string, Anomaly[]>(),
      elsewhere: [...other].map(([id, count]) => ({ frameworkId: id, count })).sort((x, y) => y.count - x.count),
    }
  }, [assignments.data, entities.data, anomalies.data, frameworkId, kind, meta.inputStatus])

  return {
    data,
    isPending: assignments.isPending,
    error: assignments.error,
    refetch: () => Promise.all([assignments.refetch(), entities.refetch(), anomalies.refetch()]),
  }
}

export interface DecisionWrite {
  id: string
  status: QuestionAssignment['status']
  comment: string | undefined
}

/**
 * One decision (or its undo). `write` only talks to the server; `commit`
 * patches the shared assignment cache (the row leaves the queue at once) and
 * revalidates in the background. The queue calls `commit` after the seal, so
 * the row doesn't vanish under the animation.
 */
export function useDecideAssignment() {
  const qc = useQueryClient()
  const write = useMutation({
    mutationFn: (v: DecisionWrite) => assignmentsApi.updateAssignment(v.id, { status: v.status, comment: v.comment }),
  })
  const commit = (v: DecisionWrite) => {
    qc.setQueryData<QuestionAssignment[]>(queryKeys.assignments.list(), (rows) =>
      rows?.map((r) => (r.id === v.id ? { ...r, status: v.status, comment: v.comment ?? r.comment } : r)),
    )
    void qc.invalidateQueries({ queryKey: queryKeys.assignments.all })
  }
  return { write: write.mutateAsync, commit }
}
