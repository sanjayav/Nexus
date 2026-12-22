/**
 * NarrativeAi — AI drafting for a qualitative answer (the narrative field of
 * the entry form, as used on the data-entry page and in the disclosure
 * editor's rail).
 *
 *   - Empty answer: "Draft with AI", grounded in the disclosure's approved values.
 *   - Text present: a menu (prompt field + Rewrite / Shorten / Expand / More
 *     formal / Translate) for the selected text, or the whole answer when
 *     nothing is selected.
 *
 * The result is never written straight into the answer: it is shown in place
 * as hunks the user accepts or rejects (components/ai/Proposal). Accepted
 * text is put into the field through the form's own setter, so it is saved,
 * validated and submitted like typed text; the AI label then stays under the
 * field and is added to the note that travels with the submission.
 *
 * Renders only the field (`children`) when the form is locked, AI is
 * unavailable, or the session is read-only.
 */
import { useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { AI_DRAFT_SELECTION_MAX_CHARS } from '../../../shared/contracts/ai'
import type { AiDraftRequest, AiGeneratedLabel } from '../../lib/api/ai'
import { errorMessage } from '../../lib/http/client'
import { Button } from '../../ui'
import { AiLabel } from '../AiLabel'
import ComposeMenu, { type ComposeRequest } from '../ai/ComposeMenu'
import { ProposalReview } from '../ai/ProposalReview'
import { useAiFeature } from '../ai/availability'
import { useDraftProposal } from '../ai/useDraftProposal'
import type { ValueEntryState } from './useValueEntry'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export interface TextRange {
  start: number
  end: number
}

export default function NarrativeAi({
  entry,
  selection,
  children,
}: {
  entry: ValueEntryState
  /** The selected range of the answer, if any. */
  selection: TextRange | null
  children: ReactNode
}) {
  const { t } = useTranslation()
  const feature = useAiFeature('generate', !entry.locked)
  const draft = useDraftProposal({ onGate: feature.refuse })
  const [range, setRange] = useState<TextRange>({ start: 0, end: 0 })
  const [used, setUsed] = useState<AiGeneratedLabel | null>(null)
  const last = useRef<{ req: AiDraftRequest; original: string } | null>(null)
  const root = useRef<HTMLDivElement>(null)

  const body = entry.body
  const label = used ? (
    <div className="mt-1.5">
      <AiLabel meta={used} />
    </div>
  ) : null
  if (entry.locked || feature.status !== 'ready') {
    return (
      <>
        {children}
        {label}
      </>
    )
  }

  const hasSelection = !!selection && selection.end > selection.start && selection.end <= body.length
  const target = hasSelection ? selection : { start: 0, end: body.length }
  const grounding: Pick<AiDraftRequest, 'questionnaireItemId' | 'section' | 'entityId'> = {
    ...(UUID.test(entry.question.id)
      ? { questionnaireItemId: entry.question.id }
      : { section: entry.question.line_item.slice(0, 200) }),
    ...(entry.assignment?.entityId && UUID.test(entry.assignment.entityId)
      ? { entityId: entry.assignment.entityId }
      : {}),
  }

  const start = (req: AiDraftRequest, original: string, at: TextRange) => {
    last.current = { req, original }
    setRange(at)
    void draft.request(req, original)
  }
  const draftFromNothing = () => start({ action: 'draft', ...grounding }, '', { start: 0, end: 0 })
  const rework = ({ action, instruction }: ComposeRequest) => {
    const text = body.slice(target.start, target.end)
    start(
      {
        action,
        selection: text.slice(0, AI_DRAFT_SELECTION_MAX_CHARS),
        ...(instruction ? { instruction } : {}),
        ...grounding,
      },
      text,
      target,
    )
  }

  const finish = () => {
    const p = draft.proposal
    const r = draft.resolved
    if (!p || !r) return
    if (r.progress.accepted > 0) {
      entry.setBody(body.slice(0, range.start) + r.text + body.slice(range.end))
      setUsed(p.meta)
      const note = t('entry.narrativeAi.note', { label: p.meta.ai_label || t('components.aiLabel.text') })
      if (!entry.comment.includes(note)) entry.setComment(entry.comment ? `${entry.comment}\n${note}` : note)
    }
    draft.reset()
    requestAnimationFrame(() => root.current?.querySelector('textarea')?.focus())
  }

  const tooLong = target.end - target.start > AI_DRAFT_SELECTION_MAX_CHARS

  return (
    <div ref={root}>
      <div className="mb-1.5 flex min-h-7 flex-wrap items-center gap-x-2 gap-y-1" data-testid="narrative-ai">
        {draft.status === 'drafting' ? (
          <>
            <span role="status" className="text-caption text-[var(--text-secondary)]">
              {t('entry.narrativeAi.drafting')}
            </span>
            <Button size="xs" variant="ghost" onClick={draft.reset}>
              {t('entry.narrativeAi.cancel')}
            </Button>
          </>
        ) : draft.status === 'review' ? (
          <span className="text-caption text-[var(--text-secondary)]">{t('entry.narrativeAi.reviewing')}</span>
        ) : !body.trim() ? (
          <Button size="sm" variant="secondary" onClick={draftFromNothing}>
            {t('entry.narrativeAi.draft')}
          </Button>
        ) : (
          <>
            <ComposeMenu
              onRequest={rework}
              disabled={tooLong}
              trigger={(props) => (
                <Button size="sm" variant="secondary" {...props}>
                  {t('entry.narrativeAi.edit')}
                </Button>
              )}
            />
            <span className="text-caption text-[var(--text-tertiary)]">
              {tooLong
                ? t('entry.narrativeAi.tooLong')
                : hasSelection
                  ? t('entry.narrativeAi.scopeSelection', { count: target.end - target.start })
                  : t('entry.narrativeAi.scopeAll')}
            </span>
          </>
        )}
        {draft.status === 'error' && (
          <span role="alert" className="flex items-center gap-1 text-caption text-[var(--status-danger)]">
            {errorMessage(draft.error)}
            {last.current && (
              <Button
                size="xs"
                variant="ghost"
                onClick={() => last.current && void draft.request(last.current.req, last.current.original)}
              >
                {t('entry.narrativeAi.retry')}
              </Button>
            )}
          </span>
        )}
      </div>

      {draft.status === 'review' && draft.proposal ? (
        <div className="rounded-control border border-[var(--border-default)] bg-[var(--bg-primary)] p-2">
          {range.start > 0 && (
            <p className="mb-2 line-clamp-2 whitespace-pre-wrap px-1 text-small text-[var(--text-tertiary)]">
              {body.slice(Math.max(0, range.start - 160), range.start)}
            </p>
          )}
          <ProposalReview
            parts={draft.proposal.parts}
            decisions={draft.proposal.decisions}
            onDecide={draft.decide}
            onAll={draft.decideEvery}
            onFinish={finish}
            meta={draft.proposal.meta}
            draft={draft.proposal.draft}
          />
          {range.end < body.length && (
            <p className="mt-2 line-clamp-2 whitespace-pre-wrap px-1 text-small text-[var(--text-tertiary)]">
              {body.slice(range.end, range.end + 160)}
            </p>
          )}
        </div>
      ) : (
        children
      )}
      {label}
    </div>
  )
}
