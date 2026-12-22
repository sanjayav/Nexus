/**
 * Assurance — query keys and hooks over ./api and the shared collection
 * endpoints. Pages read server state only through these hooks
 * (conventions: src/lib/queries/index.ts).
 */
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { collection, nexus, type ApprovedValue, type AssignmentHistory } from '../../lib/api/collection'
import { users as usersApi } from '../../lib/api/users'
import { verifyApproval } from '../../lib/approvalHash'
import { assuranceApi } from '../../lib/api/assurance'
import { queryKeys, usePeriods } from '../../lib/queries'
import { heavyQuery } from '../../lib/queries/client'
import { activePeriodId } from '../../lib/collectionValues'
import {
  auditLog,
  blockchain,
  submitAssuranceStatement,
  type AssuranceStatementPayload,
  type AuditExplorerParams,
} from './api'

export const assuranceKeys = {
  all: ['assurance'] as const,
  ledger: () => ['assurance', 'ledger'] as const,
  verify: () => ['assurance', 'verify'] as const,
  anchors: () => ['assurance', 'anchors'] as const,
  audit: (params: AuditExplorerParams) => ['assurance', 'audit', params] as const,
  actors: () => ['assurance', 'actors'] as const,
  tree: (frameworkId: string) => ['assurance', 'tree', frameworkId] as const,
  approved: (periodId: string | null, frameworkId: string) => ['assurance', 'approved', periodId, frameworkId] as const,
  lineage: (approvalIds: string[]) => ['assurance', 'lineage', ...approvalIds] as const,
}

// ── Ledger ────────────────────────────────────────────────────────────────────

export function useLedger() {
  return useQuery({
    queryKey: assuranceKeys.ledger(),
    queryFn: ({ signal }) => blockchain.list({}, signal),
    ...heavyQuery,
  })
}

/** Recomputes the whole chain on the server; runs on open and on "Verify chain". */
export function useChainVerification() {
  return useQuery({
    queryKey: assuranceKeys.verify(),
    queryFn: ({ signal }) => blockchain.verify(signal),
    staleTime: 0,
    refetchOnWindowFocus: false,
  })
}

export function useAnchors() {
  return useQuery({ queryKey: assuranceKeys.anchors(), queryFn: ({ signal }) => blockchain.listAnchors(signal) })
}

export function useAnchorTip() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => blockchain.anchorTip(),
    onSuccess: () => qc.invalidateQueries({ queryKey: assuranceKeys.anchors() }),
  })
}

// ── Audit log ─────────────────────────────────────────────────────────────────

/** One page of the explorer; the previous page stays on screen while the next loads. */
export function useAuditEvents(params: AuditExplorerParams) {
  return useQuery({
    queryKey: assuranceKeys.audit(params),
    queryFn: ({ signal }) => auditLog.explore(params, signal),
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: false,
  })
}

/** People for the actor filter. Callers without user-admin rights get an empty list (the filter hides). */
export function useAuditActors() {
  return useQuery({
    queryKey: assuranceKeys.actors(),
    queryFn: () => usersApi.list().catch(() => []),
    staleTime: 5 * 60_000,
  })
}

export function useExportAudit() {
  return useMutation({
    mutationFn: (v: { params: Omit<AuditExplorerParams, 'limit' | 'offset'>; filename: string }) =>
      auditLog.exportCsv(v.params, v.filename),
  })
}

// ── Auditor workspace ─────────────────────────────────────────────────────────

const FRAMEWORK = 'gri'

/**
 * The approved figures of the open period: the questionnaire, the period and
 * the approvals reports cite. `periodId` is null when no period exists yet.
 */
export function useApprovedFigures() {
  const periods = usePeriods()
  const periodId = periods.data ? activePeriodId(periods.data, FRAMEWORK) : null
  const period = periods.data?.find((p) => p.id === periodId) ?? null
  const tree = useQuery({
    queryKey: assuranceKeys.tree(FRAMEWORK),
    queryFn: () => nexus.tree(FRAMEWORK),
    ...heavyQuery,
  })
  const approved = useQuery({
    queryKey: assuranceKeys.approved(periodId, FRAMEWORK),
    queryFn: () => collection.approvedValues({ periodId: periodId ?? '', frameworkId: FRAMEWORK }),
    enabled: periodId !== null,
    ...heavyQuery,
  })
  const pending = periods.isPending || tree.isPending || (periodId !== null && approved.isPending)
  return {
    items: tree.data,
    approved: periodId === null ? ([] as ApprovedValue[]) : approved.data,
    period,
    periodId,
    isPending: pending,
    error: periods.error ?? tree.error ?? approved.error,
    refetch: () => {
      void periods.refetch()
      void tree.refetch()
      if (periodId) void approved.refetch()
    },
  }
}

export function useEngagements(periodId: string | null) {
  return useQuery({
    queryKey: queryKeys.assurance.list(periodId),
    queryFn: ({ signal }) => assuranceApi.list(periodId, signal),
  })
}

export interface Lineage {
  approval: ApprovedValue
  verified: boolean
  history: AssignmentHistory
}

/** Each approval behind a figure: its content hash recomputed in the browser, plus the assignment history. */
export function useLineage(approvals: ApprovedValue[] | null) {
  const ids = approvals?.map((a) => a.approvalId) ?? []
  return useQuery({
    queryKey: assuranceKeys.lineage(ids),
    enabled: approvals !== null && approvals.length > 0,
    queryFn: () =>
      Promise.all(
        (approvals ?? []).map(async (approval): Promise<Lineage> => ({
          approval,
          verified: await verifyApproval(approval),
          history: await collection.history(approval.assignmentId),
        })),
      ),
  })
}

// ── Public statement upload ───────────────────────────────────────────────────

export function useSubmitStatement() {
  return useMutation({
    mutationFn: ({ file, ...payload }: AssuranceStatementPayload & { file: File | null }) =>
      submitAssuranceStatement(payload, file),
  })
}
