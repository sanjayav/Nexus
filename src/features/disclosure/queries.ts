/**
 * Disclosure feature data layer — query keys and hooks (TanStack Query) for
 * the content index (/reports/library) and the disclosure editor
 * (/disclosure-editor/:frameworkId). Conventions: src/lib/queries/index.ts.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { assignmentsApi } from '../../lib/api/assignments'
import {
  collection,
  conceptMappings,
  nexus,
  type ConceptMappingsResp,
  type ConceptPeer,
} from '../../lib/api/collection'
import { ai, type AiAnalyzeGapsRequest } from '../../lib/api/ai'
import { materialityApi } from '../../lib/api/materiality'
import { isApiError } from '../../lib/http/client'
import { heavyQuery } from '../../lib/queries/client'
import { queryKeys } from '../../lib/queries'
import { disclosureApi, footnotes, type XbrlFootnote } from './api'

export const disclosureKeys = {
  all: ['disclosure'] as const,
  contentIndex: (frameworkId: string) => ['disclosure', 'content-index', frameworkId] as const,
  materialTopics: () => ['disclosure', 'material-topics'] as const,
  tree: (frameworkId: string) => ['disclosure', 'tree', frameworkId] as const,
  linkedPeers: (frameworkId: string) => ['disclosure', 'linked-peers', frameworkId] as const,
  conceptPeers: (itemId: string) => ['disclosure', 'concept-peers', itemId] as const,
  footnotes: (assignmentId: string) => ['disclosure', 'footnotes', assignmentId] as const,
  history: (assignmentId: string) => ['disclosure', 'history', assignmentId] as const,
}

// ── Content index ──────────────────────────────────────────────────────────

export function useContentIndex(frameworkId: string) {
  return useQuery({
    queryKey: disclosureKeys.contentIndex(frameworkId),
    queryFn: ({ signal }) => disclosureApi.contentIndex(frameworkId, signal),
    ...heavyQuery,
  })
}

/** Material topics (for the "material topic" column and filter). Optional data: failures render as no topics. */
export function useMaterialTopics() {
  return useQuery({
    queryKey: disclosureKeys.materialTopics(),
    queryFn: () => materialityApi.listMaterialTopics(),
    staleTime: 5 * 60_000,
  })
}

// ── Editor ─────────────────────────────────────────────────────────────────

export function useQuestionnaireTree(frameworkId: string) {
  return useQuery({ queryKey: disclosureKeys.tree(frameworkId), queryFn: () => nexus.tree(frameworkId), ...heavyQuery })
}

/**
 * Assignments the caller can see. Reviewers and admins read the org list
 * (shared cache: queryKeys.assignments.list); a contributor without that
 * permission falls back to their own assignments (queryKeys.assignments.mine).
 */
export function useEditorAssignments() {
  const list = useQuery({
    queryKey: queryKeys.assignments.list(),
    queryFn: () => assignmentsApi.listAssignments(),
    ...heavyQuery,
  })
  const forbidden = list.isError && isApiError(list.error) && (list.error.status === 403 || list.error.status === 401)
  const mine = useQuery({
    queryKey: queryKeys.assignments.mine(),
    queryFn: () => assignmentsApi.myAssignments(),
    enabled: forbidden,
  })
  return forbidden ? mine : list
}

/**
 * Linked-data peers for every item of a framework (the inline link badge).
 * One fetch per item, best effort; each answer also primes the per-item
 * cache the fact-details panel reads.
 */
export function useLinkedPeers(frameworkId: string, itemIds: string[]) {
  const qc = useQueryClient()
  return useQuery({
    queryKey: [...disclosureKeys.linkedPeers(frameworkId), itemIds.length] as const,
    enabled: itemIds.length > 0,
    ...heavyQuery,
    queryFn: async (): Promise<Record<string, ConceptPeer[]>> => {
      const entries = await Promise.all(
        itemIds.map(async (id): Promise<[string, ConceptPeer[]]> => {
          try {
            const res = await conceptMappings.forQuestion(id)
            qc.setQueryData<ConceptMappingsResp>(disclosureKeys.conceptPeers(id), res)
            return [id, res.mappings.filter((p) => p.questionnaire_item_id !== id)]
          } catch {
            return [id, []]
          }
        }),
      )
      return Object.fromEntries(entries)
    },
  })
}

export function useConceptPeers(itemId: string) {
  return useQuery({
    queryKey: disclosureKeys.conceptPeers(itemId),
    queryFn: () => conceptMappings.forQuestion(itemId),
    staleTime: 5 * 60_000,
  })
}

export function useOverrideConcept() {
  return useMutation({ mutationFn: (dataValueId: string) => conceptMappings.override(dataValueId) })
}

export function useFootnotes(assignmentId: string | null) {
  return useQuery({
    queryKey: disclosureKeys.footnotes(assignmentId ?? 'none'),
    queryFn: ({ signal }) => footnotes.list(assignmentId ?? '', signal).then((r) => r.footnotes),
    enabled: !!assignmentId,
  })
}

export function useAddFootnote(assignmentId: string | null) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (text: string) => footnotes.create(assignmentId ?? '', text).then((r) => r.footnote),
    onSuccess: (row) => {
      qc.setQueryData<XbrlFootnote[]>(disclosureKeys.footnotes(assignmentId ?? 'none'), (prev) => [
        ...(prev ?? []),
        row,
      ])
    },
  })
}

export function useRemoveFootnote(assignmentId: string | null) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => footnotes.remove(id),
    onSuccess: (_r, id) => {
      qc.setQueryData<XbrlFootnote[]>(disclosureKeys.footnotes(assignmentId ?? 'none'), (prev) =>
        prev?.filter((f) => f.id !== id),
      )
    },
  })
}

/** Workflow events, reminders and approvals of one assignment (the audit trail). */
export function useAssignmentHistory(assignmentId: string | null, status?: string) {
  return useQuery({
    queryKey: [...disclosureKeys.history(assignmentId ?? 'none'), status ?? ''] as const,
    queryFn: () => collection.history(assignmentId ?? ''),
    enabled: !!assignmentId,
  })
}

/** AI gap analysis — a mutation: every question is a fresh, user-initiated request. */
export function useGapAnalysis() {
  return useMutation({ mutationFn: (req: AiAnalyzeGapsRequest) => ai.analyzeGaps(req) })
}
