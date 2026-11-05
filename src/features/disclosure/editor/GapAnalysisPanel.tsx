/**
 * GapAnalysisPanel — Workiva-style "ESRS Intelligence" chat surface.
 *
 * Mounted as a tab in the DisclosureEditor right rail. Users ask natural-
 * language questions ("what's missing for ESRS E1?", "which disclosures
 * unblock assurance?") and Claude responds with structured output (summary,
 * missingItems, qualityIssues, recommendedNextSteps).
 *
 * Each missing item has an "Open" button → calls onOpenCell(qiId) which the
 * parent uses to focus the matching disclosure cell. Cell matching is best-
 * effort by gri_code + line_item; falls back to gri_code alone.
 *
 * Caching: the backend returns a cached row for 1h per (org, framework, year).
 * "Regenerate" forces a fresh call.
 */
import { useCallback, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Sparkles, Send, RefreshCw, Copy, AlertTriangle, ChevronRight, ListChecks, CheckCircle2 } from 'lucide-react'
import { ai, isAiDisabledError, isUnconfiguredError, type AiGapAnalysis, type AiGeneratedLabel, type NexusQuestionnaireItem } from '../../../lib/api'
import { AiLabel, AiDisabledNotice } from '../../data-entry/entry/AiLabel'
import { notify } from '../../../ui'
import { useIntegrationStatus, integrationMissing } from '../../../lib/integrations'
import { Skeleton } from '../../../ui/Skeleton'

export interface GapAnalysisPanelProps {
  frameworkId: string
  reportingYear: number
  /** All questionnaire items in the active framework — used to map an AI-suggested
   *  missing item back to a clickable cell id. */
  items: NexusQuestionnaireItem[]
  /** Caller focuses the matching disclosure cell in the editor document. */
  onOpenCell?: (questionnaireItemId: string) => void
}

/** i18n keys for the suggested prompts. */
const SUGGESTED_PROMPTS = [
  'disclosureEditor.gap.prompts.allGaps',
  'disclosureEditor.gap.prompts.limitedAssurance',
  'disclosureEditor.gap.prompts.prioritise',
  'disclosureEditor.gap.prompts.quality',
]

type FetchState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'error'; message: string; unconfigured?: boolean }
  | { kind: 'disabled' }
  | { kind: 'ready'; analysis: AiGapAnalysis; cached: boolean; generatedAt: string; meta: AiGeneratedLabel }

export default function GapAnalysisPanel({
  frameworkId, reportingYear, items, onOpenCell,
}: GapAnalysisPanelProps) {
  const { t } = useTranslation()
  const [question, setQuestion] = useState('')
  const [state, setState] = useState<FetchState>({ kind: 'idle' })
  const integrationStatus = useIntegrationStatus()
  // We don't disable the form purely on integration status — letting the user
  // submit and seeing the structured "ANTHROPIC_API_KEY not configured" error
  // matches the AiExtractionPanel pattern. The only thing we gate is the
  // visual "ai not configured" tooltip on the button.
  const aiUnavailable = integrationMissing(integrationStatus, 'ai')

  const run = useCallback(async (q: string, regenerate = false) => {
    if (!q.trim()) return
    setState({ kind: 'loading' })
    try {
      const res = await ai.analyzeGaps({
        frameworkId,
        reportingYear,
        question: q,
        regenerate,
      })
      setState({
        kind: 'ready',
        analysis: res.analysis,
        cached: res.cached,
        generatedAt: res.generatedAt,
        meta: { ai_generated: res.ai_generated, ai_label: res.ai_label, ai_provider: res.ai_provider, ai_model: res.ai_model, locale: res.locale },
      })
    } catch (err) {
      if (isAiDisabledError(err)) {
        setState({ kind: 'disabled' })
      } else if (isUnconfiguredError(err)) {
        setState({ kind: 'error', message: t('components.integration.ai'), unconfigured: true })
      } else {
        setState({
          kind: 'error',
          message: err instanceof Error ? err.message : t('disclosureEditor.gap.failed'),
        })
      }
    }
  }, [frameworkId, reportingYear, t])

  const handleSubmit = useCallback((e: React.FormEvent) => {
    e.preventDefault()
    void run(question)
  }, [question, run])

  const handleSuggested = useCallback((q: string) => {
    setQuestion(q)
    void run(q)
  }, [run])

  const handleRegenerate = useCallback(() => {
    if (!question.trim()) return
    void run(question, true)
  }, [question, run])

  // Resolve a missingItem (code + lineItem) → questionnaire_item id.
  // Strict match first, then code-only fallback. Returns null if no match.
  const resolveItemId = useCallback((code: string, lineItem: string): string | null => {
    const strict = items.find(i => i.gri_code === code && i.line_item === lineItem)
    if (strict) return strict.id
    const byCode = items.find(i => i.gri_code === code)
    return byCode?.id ?? null
  }, [items])

  const handleCopySummary = useCallback(() => {
    if (state.kind !== 'ready') return
    const text = [
      state.analysis.summary,
      '',
      t('disclosureEditor.gap.copyMissing', { count: state.analysis.missingCount }),
      ...state.analysis.missingItems.map(m => `  • ${m.code} — ${m.lineItem} [${m.estimated_effort}]`),
      '',
      t('disclosureEditor.gap.copyNextSteps'),
      ...state.analysis.recommendedNextSteps.map((s, i) => `  ${i + 1}. ${s}`),
    ].join('\n')
    navigator.clipboard?.writeText(text)
      .then(() => notify.success(t('disclosureEditor.gap.copied')))
      .catch(() => notify.error(t('disclosureEditor.gap.copyFailed')))
  }, [state, t])

  return (
    <div data-testid="gap-analysis-panel" className="flex flex-col gap-4 p-5">
      <header>
        <div className="flex items-center gap-2 mb-1">
          <Sparkles className="w-3.5 h-3.5 text-[var(--color-brand)]" />
          <h3 className="font-display text-[length:var(--text-base)] font-semibold text-[var(--text-primary)]">
            {t('disclosureEditor.rail.tabGap')}
          </h3>
        </div>
        <p className="text-caption text-[var(--text-tertiary)] leading-relaxed">
          {t('disclosureEditor.gap.intro')}
        </p>
      </header>

      {state.kind === 'disabled' && <AiDisabledNotice />}

      {state.kind !== 'disabled' && (
      <form onSubmit={handleSubmit} className="space-y-2">
        <label className="sr-only" htmlFor="gap-question">{t('disclosureEditor.gap.questionLabel')}</label>
        <textarea
          id="gap-question"
          value={question}
          onChange={e => setQuestion(e.target.value)}
          placeholder={t('disclosureEditor.gap.placeholder', { framework: frameworkId.toUpperCase(), year: reportingYear })}
          rows={3}
          disabled={state.kind === 'loading'}
          className="w-full px-3 py-2 rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-primary)] text-small text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:outline-none focus:ring-2 focus:ring-[var(--color-brand)] resize-none"
        />
        <div className="flex items-center justify-between gap-2">
          <button
            type="submit"
            disabled={!question.trim() || state.kind === 'loading'}
            className="inline-flex items-center gap-1 px-3 h-9 rounded-[var(--radius-md)] bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)] text-caption font-semibold hover:bg-[var(--btn-primary-bg-hover)] disabled:opacity-50 disabled:cursor-not-allowed"
            title={aiUnavailable ? t('components.integration.ai') : undefined}
          >
            <Send className="w-3 h-3" /> {t('disclosureEditor.gap.analyse')}
          </button>
          {state.kind === 'ready' && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleCopySummary}
                className="inline-flex items-center gap-1 px-2.5 h-8 rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-primary)] text-caption text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)]"
                title={t('disclosureEditor.gap.copySummary')}
              >
                <Copy className="w-3 h-3" /> {t('disclosureEditor.gap.copy')}
              </button>
              <button
                type="button"
                onClick={handleRegenerate}
                className="inline-flex items-center gap-1 px-2.5 h-8 rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-primary)] text-caption text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)]"
                title={t('disclosureEditor.gap.regenerateTitle')}
              >
                <RefreshCw className="w-3 h-3" /> {t('disclosureEditor.gap.regenerate')}
              </button>
            </div>
          )}
        </div>
      </form>
      )}

      {state.kind === 'idle' && (
        <section>
          <div className="text-caption font-semibold text-[var(--text-secondary)] mb-2">
            {t('disclosureEditor.gap.tryThese')}
          </div>
          <ul className="space-y-1">
            {SUGGESTED_PROMPTS.map(p => (
              <li key={p}>
                <button
                  type="button"
                  onClick={() => handleSuggested(t(p))}
                  className="w-full text-left px-2.5 py-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-primary)] hover:bg-[var(--bg-secondary)] text-caption text-[var(--text-secondary)]"
                  title={aiUnavailable ? t('components.integration.ai') : undefined}
                >
                  <ChevronRight className="inline w-2.5 h-2.5 text-[var(--color-brand)] mr-1" />
                  {t(p)}
                </button>
              </li>
            ))}
          </ul>
          {aiUnavailable && (
            <p className="mt-3 text-caption text-[var(--text-tertiary)] italic leading-relaxed">
              {t('components.integration.ai')}
            </p>
          )}
        </section>
      )}

      {state.kind === 'loading' && (
        <div data-testid="gap-analysis-loading" className="space-y-3">
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-3 w-full" />
          <Skeleton className="h-3 w-5/6" />
          <div className="pt-2">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full mt-1.5" />
            <Skeleton className="h-10 w-full mt-1.5" />
          </div>
        </div>
      )}

      {state.kind === 'error' && (
        <div role="alert" className="rounded-[var(--radius-sm)] border border-[var(--status-danger-line)] bg-[var(--status-danger-soft)] px-3 py-2 text-caption text-[var(--status-danger)] flex items-start gap-2">
          <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" />
          <span>{state.message}</span>
        </div>
      )}

      {state.kind === 'ready' && (
        <div className="space-y-4">
          <section>
            <AiLabel meta={state.meta} className="mb-2" />
            <div className="flex items-center gap-1.5 mb-1.5">
              <span className="text-caption font-semibold text-[var(--text-secondary)]">
                {t('disclosureEditor.gap.summary')}
              </span>
              {state.cached && (
                <span className="nx-pill" data-tone="info" data-size="sm">
                  {t('disclosureEditor.gap.cached')}
                </span>
              )}
            </div>
            <p className="text-small text-[var(--text-primary)] leading-relaxed">
              {state.analysis.summary}
            </p>
          </section>

          {state.analysis.missingItems.length > 0 && (
            <section>
              <div className="flex items-center gap-1.5 mb-2">
                <ListChecks className="w-3 h-3 text-[var(--color-brand)]" />
                <span className="text-caption font-semibold text-[var(--text-secondary)]">
                  {t('disclosureEditor.gap.missing', { count: state.analysis.missingCount })}
                </span>
              </div>
              <ul className="space-y-1.5">
                {state.analysis.missingItems.map((m, idx) => {
                  const matchId = resolveItemId(m.code, m.lineItem)
                  return (
                    <li
                      key={`${m.code}-${m.lineItem}-${idx}`}
                      className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-2.5"
                      data-testid={`gap-missing-${m.code}`}
                    >
                      <div className="flex items-start justify-between gap-2 mb-1">
                        <div className="min-w-0">
                          <div className="text-caption font-mono text-[var(--text-tertiary)]">{m.code}</div>
                          <div className="text-caption font-semibold text-[var(--text-primary)] leading-snug">
                            {m.lineItem}
                          </div>
                        </div>
                        <span className="nx-pill flex-shrink-0" data-size="sm" data-tone={effortTone(m.estimated_effort)}>
                          {t(`disclosureEditor.gap.effort.${m.estimated_effort}`, { defaultValue: m.estimated_effort })}
                        </span>
                      </div>
                      <p className="text-caption text-[var(--text-secondary)] leading-relaxed">
                        {m.why_critical}
                      </p>
                      <div className="flex items-center justify-between mt-1.5">
                        {m.suggested_owner_role && (
                          <span className="text-caption font-mono text-[var(--text-tertiary)]">
                            {t('disclosureEditor.gap.owner', { role: m.suggested_owner_role })}
                          </span>
                        )}
                        {matchId && onOpenCell && (
                          <button
                            type="button"
                            onClick={() => onOpenCell(matchId)}
                            className="inline-flex items-center gap-0.5 px-2.5 h-8 rounded-[var(--radius-sm)] bg-[var(--color-brand-soft)] text-[var(--color-brand-strong)] text-caption font-semibold hover:opacity-80"
                          >
                            {t('disclosureEditor.gap.open')} <ChevronRight className="w-2.5 h-2.5" />
                          </button>
                        )}
                      </div>
                    </li>
                  )
                })}
              </ul>
            </section>
          )}

          {state.analysis.qualityIssues.length > 0 && (
            <section>
              <div className="flex items-center gap-1.5 mb-2">
                <AlertTriangle className="w-3 h-3 text-[var(--status-warning)]" />
                <span className="text-caption font-semibold text-[var(--text-secondary)]">
                  {t('disclosureEditor.gap.qualityIssues')}
                </span>
              </div>
              <ul className="space-y-1">
                {state.analysis.qualityIssues.map((q, idx) => (
                  <li key={idx} className="text-caption text-[var(--text-secondary)] flex items-start gap-1.5">
                    <span className="font-mono text-caption text-[var(--text-tertiary)] mt-0.5">{q.code}</span>
                    <span>{q.issue}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {state.analysis.recommendedNextSteps.length > 0 && (
            <section>
              <div className="flex items-center gap-1.5 mb-2">
                <CheckCircle2 className="w-3 h-3 text-[var(--status-ok)]" />
                <span className="text-caption font-semibold text-[var(--text-secondary)]">
                  {t('disclosureEditor.gap.nextSteps')}
                </span>
              </div>
              <ol className="space-y-1 list-decimal list-inside text-caption text-[var(--text-primary)]">
                {state.analysis.recommendedNextSteps.map((s, idx) => (
                  <li key={idx} className="leading-relaxed">{s}</li>
                ))}
              </ol>
            </section>
          )}
        </div>
      )}
    </div>
  )
}

function effortTone(effort: 'low' | 'medium' | 'high'): 'success' | 'warning' | 'danger' {
  if (effort === 'low') return 'success'
  if (effort === 'medium') return 'warning'
  return 'danger'
}
