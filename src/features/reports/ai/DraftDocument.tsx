import { forwardRef, useMemo, useState } from 'react'
import { marked } from 'marked'
import DOMPurify from 'dompurify'
import { Check, Copy, Eraser, FileText } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { AiDraftResponse } from '../../../lib/api/ai'
import { useFmt } from '../../../lib/fmt'
import { Button, EmptyState, notify } from '../../../ui'
import { AiLabel } from '../../../components/AiLabel'
import { AiDisabledPanel, DraftBody, DraftProgress, StageSwap } from '../components/AiDraft'
import { sectionKey } from './catalogue'
import type { DisabledReason } from './queries'

export type Draft = AiDraftResponse & { at: number; framework: string; section: string; tone: string }
export type Stage = 'disabled' | 'generating' | 'error' | 'idle' | 'done'

/**
 * The document canvas. One stage at a time (crossfaded): disabled, drafting,
 * failed, ready, or the labelled draft with copy / insert / clear. Every copy
 * carries the AI-generated label — the text may leave the platform.
 */
const DraftDocument = forwardRef<
  HTMLElement,
  {
    stage: Stage
    draft: Draft | null
    revealKey: number
    heading: { framework: string; section: string; tone: string }
    disabledReason: DisabledReason | null
    canManage: boolean
    editorTo: string
    providerLabel: string
    model: string | null
    error: string | null
    onRetry: () => void
    onClear: () => void
  }
>(function DraftDocument(
  {
    stage,
    draft,
    revealKey,
    heading,
    disabledReason,
    canManage,
    editorTo,
    providerLabel,
    model,
    error,
    onRetry,
    onClear,
  },
  ref,
) {
  const { t } = useTranslation()
  const f = useFmt()
  const [copied, setCopied] = useState(false)
  const label = draft?.ai_label || t('aiReport.label.generated')
  const modelLine = [providerLabel, draft?.ai_model ?? model].filter(Boolean).join(' · ')
  const sectionLabel = (fw: string, value: string) => {
    const key = sectionKey(fw, value)
    return key ? t(key) : value
  }

  const html = useMemo(
    () => (draft?.text ? DOMPurify.sanitize(marked.parse(draft.text, { async: false })) : ''),
    [draft?.text],
  )

  const usage = useMemo(() => {
    const u = draft?.usage
    if (!u) return null
    const parts: string[] = []
    if (u.tokensIn != null)
      parts.push(
        t('aiReport.usage.tokensIn', { n: f.number(u.tokensIn) }) +
          (u.cached ? t('aiReport.usage.cached', { n: f.number(u.cached) }) : ''),
      )
    if (u.tokensOut != null) parts.push(t('aiReport.usage.out', { n: f.number(u.tokensOut) }))
    return parts.join(t('aiReport.usage.sep'))
  }, [draft?.usage, t, f])

  const writeClipboard = async (): Promise<boolean> => {
    if (!draft) return false
    try {
      await navigator.clipboard.writeText(
        `${draft.text.trim()}\n\n${t('aiReport.label.clipboard', { label, model: modelLine })}`,
      )
      return true
    } catch {
      notify.error(t('aiReport.toast.copyFailed'))
      return false
    }
  }
  const copy = async () => {
    if (!(await writeClipboard())) return
    setCopied(true)
    window.setTimeout(() => setCopied(false), 2000)
    notify.success(t('aiReport.toast.copied'))
  }
  // The report editor has no insertion endpoint: copy (with the label) and say where to paste.
  const insert = async () => {
    if (await writeClipboard())
      notify.success(t('aiReport.toast.insertTitle'), { description: t('aiReport.toast.insertBody') })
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
        {stage === 'done' && (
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
              variant="secondary"
              size="sm"
              onClick={() => void insert()}
              icon={<FileText className="h-3.5 w-3.5" />}
            >
              {t('aiReport.buttons.insert')}
            </Button>
          </div>
        )}
      </header>

      <StageSwap k={stage}>
        {stage === 'disabled' && disabledReason && (
          <AiDisabledPanel reason={disabledReason} canManage={canManage} editorTo={editorTo} />
        )}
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
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-5 pt-6 sm:px-12 sm:pt-9">
              <AiLabel label={draft.ai_label} />
              <span className="text-caption text-[var(--text-tertiary)]">
                {t('aiReport.label.meta', { model: modelLine, time: f.dateTime(draft.at) })}
              </span>
            </div>
            <div className="px-5 py-6 sm:px-12 sm:py-8">
              {html ? (
                <DraftBody html={html} revealKey={revealKey} />
              ) : (
                <p className="type-body text-[var(--text-tertiary)]">{t('aiReport.emptyDraft')}</p>
              )}
            </div>
            <footer className="flex flex-col gap-1 border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-5 py-3.5 text-caption text-[var(--text-tertiary)] sm:flex-row sm:items-center sm:justify-between sm:px-12">
              <span>{t('aiReport.label.review')}</span>
              {usage && <span className="tabular-nums">{usage}</span>}
            </footer>
          </div>
        )}
      </StageSwap>
    </article>
  )
})

export default DraftDocument
