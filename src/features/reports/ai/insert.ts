/**
 * Placing an accepted AI draft into a report section (POST /api/ai/insert-draft).
 * The server saves through the report lifecycle and records which blocks are
 * AI-generated; afterwards the report's cached detail is refreshed so the
 * builder shows the new text.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { TFunction } from 'i18next'
import { ai, type AiDraftRequest, type AiInsertDraftRequest } from '../../../lib/api/ai'
import { AI_DRAFT_FRAMEWORKS } from '../../../../shared/contracts/ai'
import { isApiError } from '../../../lib/http/client'
import { reportKeys } from '../queries'

export function useInsertDraft(reportId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: AiInsertDraftRequest) => ai.insertDraft(input),
    onSuccess: (_res, input) =>
      Promise.all([
        qc.invalidateQueries({ queryKey: reportKeys.detail(reportId) }),
        qc.invalidateQueries({ queryKey: reportKeys.list() }),
        qc.invalidateQueries({ queryKey: reportKeys.preview(reportId) }),
        qc.invalidateQueries({ queryKey: provenanceKey(input.sectionId) }),
      ]),
  })
}

const provenanceKey = (sectionId: string) => ['ai', 'section-provenance', sectionId] as const

/** Which blocks of a section hold AI-generated text (so the label can be shown with them). */
export function useSectionProvenance(sectionId: string | null, enabled = true) {
  return useQuery({
    queryKey: provenanceKey(sectionId ?? ''),
    queryFn: ({ signal }) => ai.sectionProvenance(sectionId ?? '', signal),
    enabled: enabled && !!sectionId,
    staleTime: 60_000,
    retry: false,
  })
}

/** The framework id the draft endpoint accepts, if the report's framework is one of them. */
export function draftFramework(id: string): AiDraftRequest['framework'] {
  return (AI_DRAFT_FRAMEWORKS as readonly string[]).includes(id) ? (id as AiDraftRequest['framework']) : undefined
}

/** Why an insertion failed, in the user's words. */
export function insertErrorMessage(e: unknown, t: TFunction): string {
  if (isApiError(e)) {
    if (e.code === 'conflict') return t('aiReport.insert.errors.conflict')
    if (e.code === 'locked_by_other') return t('aiReport.insert.errors.locked')
    if (e.code === 'not_editable' || e.code === 'forbidden') return t('aiReport.insert.errors.notEditable')
    if (e.code === 'ai_draft_not_found') return t('aiReport.insert.errors.draftGone')
    if (e.message) return e.message
  }
  return t('aiReport.insert.errors.generic')
}
