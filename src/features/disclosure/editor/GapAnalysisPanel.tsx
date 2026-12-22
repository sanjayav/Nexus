import { useState, type FormEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, ArrowRight, CheckCircle2, Copy, ListChecks, RefreshCw, Send, Sparkles } from 'lucide-react'
import { isAiDisabledError, type AiGapAnalysis } from '../../../lib/api/ai'
import type { NexusQuestionnaireItem } from '../../../lib/api/collection'
import { errorMessage, isUnconfiguredError } from '../../../lib/http/client'
import { integrationMissing, useIntegrationStatus } from '../../../lib/integrations'
import { AiDisabledNotice, AiLabel } from '../../../components/AiLabel'
import { Banner, Button, Skeleton, StatusPill, Textarea, notify } from '../../../ui'
import { useGapAnalysis } from '../queries'
import { resolveCell } from './model'

export interface GapAnalysisPanelProps {
  frameworkId: string
  reportingYear: number
  /** The framework's questionnaire items — maps a suggested missing item back to a cell. */
  items: NexusQuestionnaireItem[]
  /** Focus the matching disclosure cell in the document. */
  onOpenCell?: (questionnaireItemId: string) => void
}

const SUGGESTED_PROMPTS = ['allGaps', 'limitedAssurance', 'prioritise', 'quality'] as const
const EFFORT_TONE = { low: 'success', medium: 'warning', high: 'danger' } as const

/**
 * AI gap analysis (rail tab): ask about the framework's completeness and get
 * a structured answer — summary, missing items (each can open its cell),
 * quality issues and next steps. The server caches an answer for an hour per
 * organisation, framework and year; "Regenerate" skips the cache.
 */
export default function GapAnalysisPanel({ frameworkId, reportingYear, items, onOpenCell }: GapAnalysisPanelProps) {
  const { t } = useTranslation()
  const [question, setQuestion] = useState('')
  const gap = useGapAnalysis()
  // Submitting is never blocked on integration status: the server's
  // "not configured" answer is shown as the error, like AI extraction.
  const aiUnavailable = integrationMissing(useIntegrationStatus(), 'ai')

  const run = (q: string, regenerate = false) => {
    if (!q.trim()) return
    gap.mutate({ frameworkId, reportingYear, question: q, regenerate })
  }
  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    run(question)
  }

  const disabled = gap.isError && isAiDisabledError(gap.error)
  const errorText =
    gap.isError && !disabled
      ? isUnconfiguredError(gap.error)
        ? t('components.integration.ai')
        : errorMessage(gap.error)
      : null

  const copySummary = (a: AiGapAnalysis) => {
    const text = [
      a.summary,
      '',
      t('disclosureEditor.gap.copyMissing', { count: a.missingCount }),
      ...a.missingItems.map(
        (m) => `  • ${m.code} — ${m.lineItem} [${t(`disclosureEditor.gap.effort.${m.estimated_effort}`)}]`,
      ),
      '',
      t('disclosureEditor.gap.copyNextSteps'),
      ...a.recommendedNextSteps.map((s, i) => `  ${i + 1}. ${s}`),
    ].join('\n')
    navigator.clipboard.writeText(text).then(
      () => notify.success(t('disclosureEditor.gap.copied')),
      () => notify.error(t('disclosureEditor.gap.copyFailed')),
    )
  }

  return (
    <div data-testid="gap-analysis-panel" className="flex flex-col gap-4 p-5">
      <header>
        <h2 className="type-h3 inline-flex items-center gap-2 text-[var(--text-primary)]">
          <Sparkles className="h-3.5 w-3.5 text-[var(--color-brand)]" aria-hidden />
          {t('disclosureEditor.rail.tabGap')}
        </h2>
        <p className="mt-1 text-caption text-[var(--text-secondary)]">{t('disclosureEditor.gap.intro')}</p>
      </header>

      {disabled ? (
        <AiDisabledNotice />
      ) : (
        <form onSubmit={onSubmit} className="space-y-2">
          <Textarea
            id="gap-question"
            aria-label={t('disclosureEditor.gap.questionLabel')}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder={t('disclosureEditor.gap.placeholder', {
              framework: frameworkId.toUpperCase(),
              year: reportingYear,
            })}
            rows={3}
            disabled={gap.isPending}
          />
          <div className="flex items-center justify-between gap-2">
            <Button
              type="submit"
              size="sm"
              disabled={!question.trim()}
              loading={gap.isPending}
              icon={<Send className="h-3.5 w-3.5" aria-hidden />}
            >
              {t('disclosureEditor.gap.analyse')}
            </Button>
            {gap.isSuccess && (
              <div className="flex items-center gap-1">
                <Button
                  type="button"
                  size="xs"
                  variant="ghost"
                  onClick={() => copySummary(gap.data.analysis)}
                  icon={<Copy className="h-3 w-3" aria-hidden />}
                  aria-label={t('disclosureEditor.gap.copySummary')}
                >
                  {t('disclosureEditor.gap.copy')}
                </Button>
                <Button
                  type="button"
                  size="xs"
                  variant="ghost"
                  onClick={() => run(question, true)}
                  icon={<RefreshCw className="h-3 w-3" aria-hidden />}
                  aria-label={t('disclosureEditor.gap.regenerateTitle')}
                >
                  {t('disclosureEditor.gap.regenerate')}
                </Button>
              </div>
            )}
          </div>
        </form>
      )}

      {gap.isIdle && (
        <section>
          <p className="mb-2 text-caption font-medium text-[var(--text-tertiary)]">
            {t('disclosureEditor.gap.tryThese')}
          </p>
          <ul className="space-y-1">
            {SUGGESTED_PROMPTS.map((key) => {
              const prompt = t(`disclosureEditor.gap.prompts.${key}`)
              return (
                <li key={key}>
                  <button
                    type="button"
                    onClick={() => {
                      setQuestion(prompt)
                      run(prompt)
                    }}
                    className="flex w-full items-center gap-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] px-2.5 py-2 text-left text-caption text-[var(--text-secondary)] transition-colors duration-micro hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                  >
                    <ArrowRight className="h-3 w-3 flex-shrink-0 text-[var(--color-brand)]" aria-hidden />
                    {prompt}
                  </button>
                </li>
              )
            })}
          </ul>
          {aiUnavailable && (
            <p className="mt-3 text-caption text-[var(--text-tertiary)]">{t('components.integration.ai')}</p>
          )}
        </section>
      )}

      {gap.isPending && (
        <div data-testid="gap-analysis-loading" className="space-y-3" aria-busy="true">
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-3 w-full" />
          <Skeleton className="h-3 w-5/6" />
          <div className="space-y-1.5 pt-2">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-10 w-full" />
            ))}
          </div>
        </div>
      )}

      {errorText && (
        <Banner tone="danger" icon={<AlertTriangle className="h-4 w-4" aria-hidden />}>
          {errorText}
        </Banner>
      )}

      {gap.isSuccess && <GapResult res={gap.data} items={items} onOpenCell={onOpenCell} />}
    </div>
  )
}

function GapResult({
  res,
  items,
  onOpenCell,
}: {
  res: NonNullable<ReturnType<typeof useGapAnalysis>['data']>
  items: NexusQuestionnaireItem[]
  onOpenCell?: (id: string) => void
}) {
  const { t } = useTranslation()
  const a = res.analysis
  const meta = {
    ai_generated: res.ai_generated,
    ai_label: res.ai_label,
    ai_provider: res.ai_provider,
    ai_model: res.ai_model,
    locale: res.locale,
  }
  return (
    <div className="space-y-5">
      <section>
        <AiLabel meta={meta} className="mb-2" />
        <div className="mb-1.5 flex items-center gap-1.5">
          <p className="text-caption font-medium text-[var(--text-tertiary)]">{t('disclosureEditor.gap.summary')}</p>
          {res.cached && (
            <StatusPill tone="info" size="sm">
              {t('disclosureEditor.gap.cached')}
            </StatusPill>
          )}
        </div>
        <p className="text-small text-[var(--text-primary)]">{a.summary}</p>
      </section>

      {a.missingItems.length > 0 && (
        <ResultSection
          icon={<ListChecks className="h-3.5 w-3.5 text-[var(--color-brand)]" aria-hidden />}
          title={t('disclosureEditor.gap.missing', { count: a.missingCount })}
        >
          <ul className="space-y-1.5">
            {a.missingItems.map((m, idx) => {
              const matchId = resolveCell(items, m.code, m.lineItem)
              return (
                <li
                  key={`${m.code}-${m.lineItem}-${idx}`}
                  className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] p-3"
                  data-testid={`gap-missing-${m.code}`}
                >
                  <div className="mb-1 flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-mono text-caption text-[var(--text-tertiary)]">{m.code}</p>
                      <p className="text-caption font-medium text-[var(--text-primary)]">{m.lineItem}</p>
                    </div>
                    <StatusPill tone={EFFORT_TONE[m.estimated_effort]} size="sm" className="flex-shrink-0">
                      {t(`disclosureEditor.gap.effort.${m.estimated_effort}`, { defaultValue: m.estimated_effort })}
                    </StatusPill>
                  </div>
                  <p className="text-caption text-[var(--text-secondary)]">{m.why_critical}</p>
                  <div className="mt-2 flex items-center justify-between gap-2">
                    {m.suggested_owner_role ? (
                      <span className="text-caption text-[var(--text-tertiary)]">
                        {t('disclosureEditor.gap.owner', { role: m.suggested_owner_role })}
                      </span>
                    ) : (
                      <span />
                    )}
                    {matchId && onOpenCell && (
                      <Button
                        size="xs"
                        variant="secondary"
                        onClick={() => onOpenCell(matchId)}
                        icon={<ArrowRight className="h-3 w-3" aria-hidden />}
                        iconPosition="right"
                      >
                        {t('disclosureEditor.gap.open')}
                      </Button>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        </ResultSection>
      )}

      {a.qualityIssues.length > 0 && (
        <ResultSection
          icon={<AlertTriangle className="h-3.5 w-3.5 text-[var(--status-warning)]" aria-hidden />}
          title={t('disclosureEditor.gap.qualityIssues')}
        >
          <ul className="space-y-1">
            {a.qualityIssues.map((q, idx) => (
              <li key={idx} className="flex items-start gap-1.5 text-caption text-[var(--text-secondary)]">
                <span className="font-mono text-[var(--text-tertiary)]">{q.code}</span>
                <span>{q.issue}</span>
              </li>
            ))}
          </ul>
        </ResultSection>
      )}

      {a.recommendedNextSteps.length > 0 && (
        <ResultSection
          icon={<CheckCircle2 className="h-3.5 w-3.5 text-[var(--status-success)]" aria-hidden />}
          title={t('disclosureEditor.gap.nextSteps')}
        >
          <ol className="list-inside list-decimal space-y-1 text-caption text-[var(--text-primary)]">
            {a.recommendedNextSteps.map((s, idx) => (
              <li key={idx}>{s}</li>
            ))}
          </ol>
        </ResultSection>
      )}
    </div>
  )
}

function ResultSection({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <section>
      <p className="mb-2 inline-flex items-center gap-1.5 text-caption font-medium text-[var(--text-tertiary)]">
        {icon}
        {title}
      </p>
      {children}
    </section>
  )
}
