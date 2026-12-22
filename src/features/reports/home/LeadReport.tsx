import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, ArrowRight, Lock, PenLine } from 'lucide-react'
import { ButtonLink, NumberTicker, Progress, StatusPill } from '../../../ui'
import { useFmt } from '../../../lib/fmt'
import type { ReportSummary } from '../api'
import { REPORT_STATE_TONE, isFrozen, nextStep, nextStepPath, yearLabel } from '../present'
import ReportLifecycle from '../components/ReportLifecycle'

/**
 * The report that matters now, as the lead object of the publish centre:
 * where it stands in the lifecycle, how far the writing is, and the one
 * thing to do next.
 */
export default function LeadReport({ r }: { r: ReportSummary }) {
  const { t, i18n } = useTranslation()
  const f = useFmt()
  const step = nextStep(r)
  const label = r.currentVersion?.label ?? ''
  const pct = r.sections.total ? (r.sections.final / r.sections.total) * 100 : 0

  return (
    <section aria-labelledby="lead-h" className="surface-paper overflow-hidden rounded-[var(--radius-xl)]">
      <div className="grid gap-8 p-6 sm:p-8 lg:grid-cols-[minmax(0,1fr)_280px]">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-small text-[var(--text-tertiary)]">
            <span>
              {yearLabel(r.year, i18n.language)} ·{' '}
              {t(`reports.frameworks.${r.frameworkId}`, { defaultValue: r.frameworkId.toUpperCase() })}
            </span>
            <StatusPill size="sm" tone={REPORT_STATE_TONE[r.state]}>
              {t(`reports.state.${r.state}`)}
            </StatusPill>
          </div>
          <h2
            id="lead-h"
            className="type-h1 mt-2 text-[var(--text-primary)] text-balance"
            lang={r.language === 'zh' ? 'zh-CN' : 'en'}
          >
            <Link
              to={`/reports/${r.id}`}
              className="rounded-[var(--radius-sm)] hover:underline hover:decoration-[var(--border-strong)] hover:underline-offset-4"
            >
              {r.title}
            </Link>
          </h2>
          <p className="mt-1 text-small text-[var(--text-tertiary)]">
            {t('reports.home.owner', { owner: r.ownerName ?? '—' })}
          </p>

          <div className="mt-6 overflow-x-auto pb-1">
            <ReportLifecycle state={r.state} />
          </div>

          <div className="mt-6 flex flex-col gap-4 border-t border-[var(--border-subtle)] pt-6 sm:flex-row sm:items-center sm:justify-between">
            <p className="max-w-[56ch] text-lead text-[var(--text-secondary)]">
              {t(`reports.home.next.${step}`, {
                count: r.sections.mine,
                label,
                final: r.sections.final,
                total: r.sections.total,
              })}
            </p>
            <ButtonLink
              to={nextStepPath(r.id, step)}
              variant="primary"
              icon={step === 'sign' ? <PenLine className="h-4 w-4" /> : undefined}
              className="flex-shrink-0"
            >
              {t(`reports.home.cta.${step}`)}
              <ArrowRight className="h-4 w-4" aria-hidden />
            </ButtonLink>
          </div>
        </div>

        <div className="flex flex-col gap-5 rounded-[var(--radius-lg)] bg-[var(--bg-secondary)] p-5">
          <div>
            <div className="text-small text-[var(--text-secondary)]">{t('reports.home.sectionsFinal')}</div>
            <div className="mt-1 flex items-baseline gap-1.5">
              <NumberTicker value={r.sections.final} className="type-display tabular-nums text-[var(--text-primary)]" />
              <span className="text-lead tabular-nums text-[var(--text-tertiary)]">/ {r.sections.total}</span>
            </div>
            <Progress
              value={pct}
              size="sm"
              className="mt-3"
              label={t('reports.home.progressAria')}
              tone={pct >= 100 ? 'success' : 'brand'}
            />
          </div>
          <dl className="space-y-2 border-t border-[var(--border-subtle)] pt-4 text-small">
            {r.sections.mine > 0 && (
              <div className="flex justify-between gap-3">
                <dt className="text-[var(--text-tertiary)]">{t('reports.home.mineLabel')}</dt>
                <dd className="tabular-nums text-[var(--text-primary)]">{r.sections.mine}</dd>
              </div>
            )}
            {r.sections.inReview > 0 && (
              <div className="flex justify-between gap-3">
                <dt className="text-[var(--text-tertiary)]">{t('reports.home.inReviewLabel')}</dt>
                <dd className="tabular-nums text-[var(--text-primary)]">{r.sections.inReview}</dd>
              </div>
            )}
            {r.sections.stale > 0 && (
              <div className="flex justify-between gap-3">
                <dt className="inline-flex items-center gap-1 text-[var(--status-warning)]">
                  <AlertTriangle className="h-3.5 w-3.5" aria-hidden />
                  {t('reports.home.staleLabel')}
                </dt>
                <dd className="tabular-nums text-[var(--text-primary)]">{r.sections.stale}</dd>
              </div>
            )}
            {r.nextDue && r.state === 'drafting' && (
              <div className="flex justify-between gap-3">
                <dt className="text-[var(--text-tertiary)]">{t('reports.home.nextDueLabel')}</dt>
                <dd className="tabular-nums text-[var(--text-primary)]">{f.date(r.nextDue)}</dd>
              </div>
            )}
            {r.currentVersion && isFrozen(r.state) && (
              <div className="flex items-center justify-between gap-3">
                <dt className="inline-flex items-center gap-1 text-[var(--text-tertiary)]">
                  <Lock className="h-3.5 w-3.5" aria-hidden />
                  {r.currentVersion.label}
                </dt>
                <dd
                  className="truncate font-mono text-caption text-[var(--text-secondary)]"
                  title={r.currentVersion.contentHash}
                >
                  {r.currentVersion.contentHash.slice(0, 12)}
                </dd>
              </div>
            )}
          </dl>
        </div>
      </div>
    </section>
  )
}
