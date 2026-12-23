/**
 * One AI drafting round: ask for a draft (POST /api/ai/draft), hold it as a
 * proposal against the user's text, track the per-hunk decisions. Used by
 * every place that drafts or reworks text, so the behaviour is the same in
 * the disclosure editor, data entry, the report builder and the AI studio.
 */
import { useCallback, useMemo, useRef, useState } from 'react'
import { ai, type AiDraftRequest, type AiDraftResponse, type AiGeneratedLabel } from '../../lib/api/ai'
import { gateReasonOf, type AiGateReason } from './availability'
import {
  buildProposal,
  decideAll,
  proposalProgress,
  resolveProposal,
  type Decision,
  type Decisions,
  type ProposalPart,
} from './proposal'

export interface ActiveProposal {
  draft: AiDraftResponse
  /** The user's text the draft is compared with ('' when drafting from nothing). */
  original: string
  parts: ProposalPart[]
  decisions: Decisions
  meta: AiGeneratedLabel
}

export type DraftStatus = 'idle' | 'drafting' | 'review' | 'error'

export function labelOf(r: AiGeneratedLabel): AiGeneratedLabel {
  return {
    ai_generated: true,
    ai_label: r.ai_label,
    ai_provider: r.ai_provider,
    ai_model: r.ai_model,
    locale: r.locale,
  }
}

export function useDraftProposal(opts: { onGate?: (reason: AiGateReason) => void } = {}) {
  const [status, setStatus] = useState<DraftStatus>('idle')
  const [proposal, setProposal] = useState<ActiveProposal | null>(null)
  const [error, setError] = useState<unknown>(null)
  const abort = useRef<AbortController | null>(null)
  const onGate = useRef(opts.onGate)
  onGate.current = opts.onGate

  const request = useCallback(async (req: AiDraftRequest, original = ''): Promise<AiDraftResponse | null> => {
    abort.current?.abort()
    const ctrl = new AbortController()
    abort.current = ctrl
    setStatus('drafting')
    setError(null)
    setProposal(null)
    try {
      const draft = await ai.draft(req, ctrl.signal)
      if (ctrl.signal.aborted) return null
      setProposal({
        draft,
        original,
        parts: buildProposal(original, draft, req.action === 'translate' ? 'paragraph' : 'auto'),
        decisions: {},
        meta: labelOf(draft),
      })
      setStatus('review')
      return draft
    } catch (err) {
      if (ctrl.signal.aborted) return null
      const gate = gateReasonOf(err)
      if (gate) onGate.current?.(gate)
      setError(err)
      setStatus('error')
      return null
    }
  }, [])

  const decide = useCallback((id: number, decision: Decision) => {
    setProposal((p) => (p ? { ...p, decisions: { ...p.decisions, [id]: decision } } : p))
  }, [])
  const decideEvery = useCallback((decision: Decision) => {
    setProposal((p) => (p ? { ...p, decisions: decideAll(p.parts, p.decisions, decision) } : p))
  }, [])
  const reset = useCallback(() => {
    abort.current?.abort()
    setProposal(null)
    setError(null)
    setStatus('idle')
  }, [])

  const resolved = useMemo(
    () =>
      proposal
        ? {
            text: resolveProposal(proposal.parts, proposal.decisions),
            progress: proposalProgress(proposal.parts, proposal.decisions),
          }
        : null,
    [proposal],
  )

  return { status, proposal, error, resolved, request, decide, decideEvery, reset }
}
