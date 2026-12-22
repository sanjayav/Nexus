import { forwardRef, useMemo, useState } from 'react'
import { Check, Copy, Eraser, FileInput } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { AiDraftResponse } from '../../../lib/api/ai'
import { useFmt } from '../../../lib/fmt'
import { Button, EmptyState, notify } from '../../../ui'
import AiGate from '../../../components/ai/AiGate'
import { DraftPreview } from '../../../components/ai/ProposalReview'
import type { AiGateReason } from '../../../components/ai/availability'
import { labelOf } from '../../../components/ai/useDraftProposal'
import { AiDisabledPanel, DraftProgress, StageSwap } from '../components/AiDraft'
import { sectionKey, type DraftTone } from './catalogue'
import InsertDraftSheet from './InsertDraftSheet'
import type { DisabledReason } from './queries'

export type Draft = AiDraftResponse & { at: number; framework: string; section: string; tone: DraftTone }
export type Stage = 'disabled' | 'generating' | 'error' | 'idle' | 'done'

/**
 * The document canvas. One stage at a time (crossfaded): disabled, drafting,
 * failed, ready, or the labelled draft. The draft is shown the same way as
 * everywhere else AI writes (components/ai/Proposal): cited figures with
 * their numbered sources, numerals that match no approved value called out.
 * "Insert into report" places it in a report section through the server;
 * a copy carries the AI-generated label, because the text may leave the platform.
 */
const DraftDocument = forwardRef<
  HTMLElement,
  {
    stage: Stage
    draft: Draft | null
    heading: { framework: string; section: string; tone: string }
    disabledReason: DisabledReason | null
    /** A refusal that is not about the AI switch: the read-only demo or an expired trial. */
    gate: AiGateReason | null
    canManage: boolean
    editorTo: string
    providerLabel: string
    model: string | null
    error: string | null
    onRetry: () => void
    onClear: () => void
  }
>(function DraftDocument(
  { stage, draft, heading, disabledReason, gate, canManage, editorTo, providerLabel, model, error, onRetry, onClear },
  ref,
) {
  const { t } = useTranslation()
  const f = useFmt()
  const [copied, setCopied] = useState(false)
  const [inserting, setInserting] = useState(false)
  // The sheet (and its report list) is only loaded once the user asks to insert.
  const [sheetUsed, setSheetUsed] = useState(false)
  const label = draft?.ai_label || t('aiReport.label.generated')
  const modelLine = [providerLabel, draft?.ai_model ?? model].filter(Boolean).join(' · ')
  const sectionLabel = (fw: string, value: string) => {
    const key = sectionKey(fw, value)
    return key ? t(key) : value
  }

  const usage = useMemo(() => {
    const u = draft?.usage
    if (!u) return null
    return [
      t('aiReport.usage.tokensIn', { n: f.number(u.tokensIn) }) +
        (u.cached ? t('aiReport.usage.cached', { n: f.number(u.cached) }) : ''),
      t('aiReport.usage.out', { n: f.number(u.tokensOut) }),
    ].join(t('aiReport.usage.sep'))
  }, [draft?.usage, t, f])

  const copy = async () => {
    if (!draft) return
    try {
      await navigator.clipboard.writeText(
        `${draft.text.trim()}\n\n${t('aiReport.label.clipboard', { label, model: modelLine })}`,
      )
    } catch {
      notify.error(t('aiReport.toast.copyFailed'))
      return
    }
    setCopied(true)
    window.setTimeout(() => setCopied(false), 2000)
    notify.success(t('aiReport.toast.copied'))
  }

  return (
    <article
      ref={ref}
      aria-labelledby="ai-doc-title"
      aria-busy={stage === 'generating'}
      className={`surface-paper min-w-0 scroll-mt-4 overflow-hidden ${stage === 'disabled' ? 'order-first lg:order-none' : ''}`}
    >
      <header className="flex flex-col gap-3 border-b border-[var(--border-subtle)] px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-8">
        <div className="min-w-0">
          <p className="text-caption text-[var(--text-tertiary)]">
            {t(`aiReport.frameworks.${heading.framework}`)}
            {t('aiReport.usage.sep')}
            {t(`aiReport.tones.${heading.tone}`)}
          </p>
          <h2 id="ai-doc-title" className="type-h3 mt-0.5 truncate text-[var(--text-primary)]">
            {sectionLabel(heading.framework, heading.section)}
          </h2>
        </div>
        {stage === 'done' && draft && (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void copy()}
              icon={copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            >
              {copied ? t('aiReport.buttons.copied') : t('aiReport.buttons.copy')}
            </Button>
            <Button variant="ghost" size="sm" onClick={onClear} icon={<Eraser className="h-3.5 w-3.5" />}>
              {t('aiReport.buttons.clear')}
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                setSheetUsed(true)
                setInserting(true)
              }}
              disabled={!draft.draftId}
              title={draft.draftId ? undefined : t('aiReport.insert.notStored')}
              icon={<FileInput className="h-3.5 w-3.5" />}
            >
              {t('aiReport.buttons.insert')}
            </Button>
          </div>
        )}
      </header>

      <StageSwap k={stage}>
        {stage === 'disabled' &&
          (gate ? (
            <AiGate reason={gate} className="sm:px-12" />
          ) : (
            disabledReason && <AiDisabledPanel reason={disabledReason} canManage={canManage} editorTo={editorTo} />
          ))}
        {stage === 'generating' && (
          <DraftProgress section={sectionLabel(heading.framework, heading.section)} provider={providerLabel} />
        )}
        {stage === 'error' && (
          <EmptyState
            variant="error"
            title={t('aiReport.errors.draftFailed')}
            body={t('aiReport.errors.draftFailedBody')}
            detail={error}
            onRetry={onRetry}
          />
        )}
        {stage === 'idle' && (
          <EmptyState art="published" title={t('aiReport.empty.title')} body={t('aiReport.empty.body')} />
        )}
        {stage === 'done' && draft && (
          <div>
            <div className="px-5 py-6 sm:px-12 sm:py-9">
              <DraftPreview
                className="max-w-measure"
                draft={draft}
                meta={labelOf(draft)}
                grounding={draft.grounding}
                aside={<span>{t('aiReport.label.meta', { model: modelLine, time: f.dateTime(draft.at) })}</span>}
              />
            </div>
            <footer className="flex flex-col gap-1 border-t border-[var(--border-subtle)] px-5 py-3.5 text-caption text-[var(--text-tertiary)] sm:flex-row sm:items-center sm:justify-between sm:px-12">
              <span>{t('aiReport.label.review')}</span>
              {usage && <span className="tabular-nums">{usage}</span>}
            </footer>
            {sheetUsed && <InsertDraftSheet open={inserting} onClose={() => setInserting(false)} draft={draft} />}
          </div>
        )}
      </StageSwap>
    </article>
  )
})

export default DraftDocument
