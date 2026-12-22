/**
 * AiExtractionPanel — AI extraction for one evidence file: the model reads
 * the document and suggests the value, shown as a tinted AI row with the
 * source file, the model's reason and Accept / Dismiss.
 *
 * It starts by itself for a file that was just uploaded (`autoStart`), once
 * per file; for files already on the assignment it is a quiet action. When
 * AI is off, not configured, or the session is read-only (public demo,
 * expired trial) nothing is rendered: the form works without it.
 *
 * Composition contract: the parent owns the entry form. On accept it gets
 * the structured result plus the API's AI-content label, so the value carries
 * the label until a person edits it. The audit-trail link
 * (/ai/accept-extraction) is made by the entry pipeline when the value is saved.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, FileText } from 'lucide-react'
import { ai, type AiExtractionResult, type AiGeneratedLabel } from '../../lib/api/ai'
import { nexus } from '../../lib/api/collection'
import { errorMessage } from '../../lib/http/client'
import { useFmt } from '../../lib/fmt'
import { AiMark, Button, notify } from '../../ui'
import { AiLabel } from '../AiLabel'
import { gateReasonOf, useAiFeature } from '../ai/availability'

interface Props {
  evidenceId: string
  /** Shown on the source chip. */
  filename?: string
  /** Optional hints forwarded to the model to anchor the extraction. */
  questionnaireItemId?: string
  expectedUnit?: string
  expectedPeriod?: string
  lineItemHint?: string
  /** Invoked when the user accepts the suggested value. */
  onAccept: (extraction: AiExtractionResult, meta: AiGeneratedLabel | null) => void
  /** Disables the actions (e.g. the parent is submitting). */
  disabled?: boolean
  /** Start reading as soon as the panel appears (the file was just uploaded). */
  autoStart?: boolean
}

type Status =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'result'; extraction: AiExtractionResult; meta: AiGeneratedLabel }
  | { kind: 'accepted'; meta: AiGeneratedLabel }

/** Files already read automatically in this session: a remount must not spend another model call. */
const autoStarted = new Set<string>()

export default function AiExtractionPanel({
  evidenceId,
  filename,
  questionnaireItemId,
  expectedUnit,
  expectedPeriod,
  lineItemHint,
  onAccept,
  disabled,
  autoStart = false,
}: Props) {
  const { t } = useTranslation()
  const f = useFmt()
  const feature = useAiFeature('generate')
  const [status, setStatus] = useState<Status>({ kind: 'idle' })
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])

  const { refuse } = feature
  const run = useCallback(async () => {
    setStatus({ kind: 'loading' })
    try {
      const res = await ai.extractEvidence({
        evidenceId,
        questionnaireItemId,
        expectedUnit,
        expectedPeriod,
        lineItemHint,
      })
      if (!alive.current) return
      const { extraction, ai_generated, ai_label, ai_provider, ai_model, locale } = res
      setStatus({ kind: 'result', extraction, meta: { ai_generated, ai_label, ai_provider, ai_model, locale } })
    } catch (e) {
      if (!alive.current) return
      const gate = gateReasonOf(e)
      if (gate) {
        refuse(gate)
        setStatus({ kind: 'idle' })
        return
      }
      setStatus({ kind: 'error', message: errorMessage(e) })
    }
  }, [evidenceId, questionnaireItemId, expectedUnit, expectedPeriod, lineItemHint, refuse])

  const ready = feature.status === 'ready'
  useEffect(() => {
    if (!autoStart || !ready || disabled || autoStarted.has(evidenceId)) return
    autoStarted.add(evidenceId)
    void run()
  }, [autoStart, ready, disabled, evidenceId, run])

  // Off, still checking, or read-only: no AI row at all.
  if (feature.status === 'off' || feature.status === 'checking') return null

  const source = filename ? (
    <button
      type="button"
      onClick={() => {
        nexus.openEvidence(evidenceId).catch(() => notify.error(t('entry.evidence.openFailed')))
      }}
      className="chip max-w-[200px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
      title={filename}
    >
      <FileText className="h-3 w-3 flex-shrink-0" aria-hidden />
      <span className="truncate">{filename}</span>
    </button>
  ) : null

  if (status.kind === 'idle') {
    return (
      <Button
        size="xs"
        variant="ghost"
        className="-ml-2"
        onClick={() => void run()}
        disabled={disabled}
        aria-label={t('entry.aiExtract.extractFrom', { file: filename ?? '' })}
      >
        {t('entry.aiExtract.extract')}
      </Button>
    )
  }

  if (status.kind === 'loading') {
    return (
      <AiMark density="compact" role="status" aria-label={t('entry.aiExtract.title')}>
        <p className="text-caption text-[var(--text-secondary)]">{t('entry.aiExtract.reading')}</p>
      </AiMark>
    )
  }

  if (status.kind === 'error') {
    return (
      <div role="alert" className="border-l-2 border-[var(--status-danger)] pl-3">
        <p className="text-caption font-medium text-[var(--text-primary)]">{t('entry.aiExtract.failed')}</p>
        <p className="break-words text-caption text-[var(--text-secondary)]">{status.message}</p>
        <Button size="xs" variant="ghost" className="-ml-2 mt-0.5" onClick={() => void run()} disabled={disabled}>
          {t('entry.aiExtract.tryAgain')}
        </Button>
      </div>
    )
  }

  if (status.kind === 'accepted') {
    return (
      <AiMark density="compact" label={<AiLabel meta={status.meta} />}>
        <p className="text-caption text-[var(--text-secondary)]">{t('entry.aiExtract.accepted')}</p>
      </AiMark>
    )
  }

  const x = status.extraction
  const pct = Math.round(x.confidence * 100)
  const level = x.confidence >= 0.8 ? 'high' : x.confidence >= 0.5 ? 'medium' : 'low'
  return (
    <AiMark
      as="section"
      density="compact"
      aria-label={t('entry.aiExtract.title')}
      label={<AiLabel meta={status.meta} />}
      data-testid="ai-extraction"
    >
      <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-2">
        <div className="min-w-0">
          <div className="text-caption text-[var(--text-tertiary)]">{t('entry.aiExtract.suggested')}</div>
          <div className="type-figure text-h2 text-[var(--text-primary)]">
            {f.exact(x.value)}
            {x.unit && <span className="ml-1 text-caption font-normal text-[var(--text-secondary)]">{x.unit}</span>}
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <Button size="sm" variant="ghost" onClick={() => setStatus({ kind: 'idle' })}>
            {t('entry.aiExtract.dismiss')}
          </Button>
          <Button
            size="sm"
            variant="primary"
            disabled={disabled}
            onClick={() => {
              onAccept(x, status.meta)
              setStatus({ kind: 'accepted', meta: status.meta })
            }}
          >
            {t('entry.aiExtract.accept')}
          </Button>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-caption text-[var(--text-secondary)]">
        {source}
        {x.period && <span>{x.period}</span>}
        {x.supplier && <span>· {x.supplier}</span>}
        <span
          className={`inline-flex items-center gap-1 ${level === 'low' ? 'text-[var(--status-warning)]' : 'text-[var(--text-tertiary)]'}`}
        >
          {level === 'low' && <AlertTriangle className="h-3 w-3" aria-hidden />}
          {t('entry.aiExtract.confidence', { level: t(`entry.aiExtract.${level}`), pct })}
        </span>
      </div>
      <p className="mt-1.5 text-caption text-[var(--text-secondary)]">
        <span className="text-[var(--text-tertiary)]">{t('entry.aiExtract.reasoning')} </span>
        {x.reasoning}
      </p>
      {x.additionalNotes && <p className="mt-1 text-caption text-[var(--text-tertiary)]">{x.additionalNotes}</p>}
    </AiMark>
  )
}
