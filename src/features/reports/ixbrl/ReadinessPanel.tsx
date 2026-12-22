import { CircleDashed, Loader2, ShieldCheck, XCircle } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useFmt } from '../../../lib/fmt'
import { Button, NumberTicker, SplitBar } from '../../../ui'
import type { IxbrlPreviewResult, IxbrlValidationResult } from '../api'

/**
 * The lead: how much of the required concept set carries a tagged value
 * (one proportion bar: tagged vs missing), and an unmistakable validation
 * state — not run, running, passed or failed — with its one next action.
 */
export default function ReadinessPanel({
  result,
  factCount,
  validation,
  validating,
  onValidate,
  onReview,
}: {
  result: IxbrlPreviewResult
  factCount: number
  validation: IxbrlValidationResult | null
  validating: boolean
  onValidate: () => void
  onReview: () => void
}) {
  const { t } = useTranslation()
  const f = useFmt()
  const total = result.coverage.length
  const mapped = result.coverage.filter((c) => c.mapped).length
  const missing = total - mapped
  const pct = total > 0 ? (mapped / total) * 100 : 0

  return (
    <section
      aria-label={t('ixbrl.stats.label')}
      className="surface-paper grid overflow-hidden lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]"
    >
      <div className="p-5 sm:p-6">
        <p className="text-caption text-[var(--text-tertiary)]">{t('ixbrl.readiness.coverage')}</p>
        <div className="mt-1.5 flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <NumberTicker
            value={Math.floor(pct)}
            format="percent"
            className="type-display type-figure text-[var(--text-primary)]"
          />
          <span className="text-small text-[var(--text-secondary)]">
            {t('ixbrl.readiness.coverageBody', { mapped: f.number(mapped), total: f.number(total) })}
          </span>
        </div>
        <SplitBar
          className="mt-4"
          height={10}
          legend
          aria-label={t('ixbrl.readiness.barLabel', { mapped: f.number(mapped), missing: f.number(missing) })}
          segments={[
            {
              id: 'tagged',
              value: mapped,
              color: 'var(--color-signal)',
              label: t('ixbrl.readiness.tagged'),
              display: f.number(mapped),
            },
            {
              id: 'missing',
              value: missing,
              color: 'var(--status-warning)',
              label: t('ixbrl.readiness.missing'),
              display: f.number(missing),
            },
          ]}
        />
        <dl className="mt-5 flex flex-wrap gap-x-8 gap-y-3 border-t border-[var(--border-subtle)] pt-4">
          <Stat label={t('ixbrl.stats.facts')} value={f.number(factCount)} />
          <Stat label={t('ixbrl.readiness.contexts')} value={f.number(result.contexts)} />
          <Stat label={t('ixbrl.readiness.units')} value={f.number(result.units)} />
          <Stat label={t('ixbrl.readiness.warnings')} value={f.number(result.warnings.length)} />
        </dl>
      </div>
      <ValidationState validation={validation} validating={validating} onValidate={onValidate} onReview={onReview} />
    </section>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-caption text-[var(--text-tertiary)]">{label}</dt>
      <dd className="mt-0.5 text-small font-medium tabular-nums text-[var(--text-primary)]">{value}</dd>
    </div>
  )
}

type Tone = 'idle' | 'running' | 'passed' | 'failed'

const TONE: Record<Tone, { box: string; icon: string }> = {
  idle: { box: 'bg-[var(--bg-secondary)]', icon: 'text-[var(--text-tertiary)]' },
  running: { box: 'bg-[var(--bg-secondary)]', icon: 'text-[var(--text-secondary)]' },
  passed: { box: 'bg-[var(--status-success-soft)]', icon: 'text-[var(--status-success)]' },
  failed: { box: 'bg-[var(--status-danger-soft)]', icon: 'text-[var(--status-danger)]' },
}

function ValidationState({
  validation,
  validating,
  onValidate,
  onReview,
}: {
  validation: IxbrlValidationResult | null
  validating: boolean
  onValidate: () => void
  onReview: () => void
}) {
  const { t } = useTranslation()
  const tone: Tone = validating ? 'running' : !validation ? 'idle' : validation.valid ? 'passed' : 'failed'
  const icon: Record<Tone, ReactNode> = {
    idle: <CircleDashed className="h-6 w-6" aria-hidden />,
    running: <Loader2 className="h-6 w-6 animate-spin" aria-hidden />,
    passed: <ShieldCheck className="h-6 w-6" aria-hidden />,
    failed: <XCircle className="h-6 w-6" aria-hidden />,
  }
  const errors = validation?.errors.length ?? 0
  const warnings = validation?.warnings.length ?? 0

  return (
    <div
      role="status"
      aria-live="polite"
      data-state={tone}
      className={`flex flex-col justify-between gap-5 border-t border-[var(--border-subtle)] p-5 sm:p-6 lg:border-l lg:border-t-0 ${TONE[tone].box}`}
    >
      <div>
        <p className="text-caption text-[var(--text-tertiary)]">{t('ixbrl.stats.validation')}</p>
        <div className="mt-2 flex items-start gap-3">
          <span className={`mt-0.5 flex-shrink-0 ${TONE[tone].icon}`}>{icon[tone]}</span>
          <div className="min-w-0">
            <p className="type-h3 text-[var(--text-primary)]">
              {t(`ixbrl.readiness.state.${tone}.title`, { count: errors })}
            </p>
            <p className="mt-1 text-small text-[var(--text-secondary)]">
              {tone === 'failed' || tone === 'passed'
                ? t('ixbrl.readiness.issueCount', { errors, warnings })
                : t(`ixbrl.readiness.state.${tone}.body`)}
            </p>
          </div>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {tone === 'failed' || tone === 'passed' ? (
          <>
            <Button size="sm" variant="secondary" onClick={onReview}>
              {t('ixbrl.readiness.review')}
            </Button>
            <Button size="sm" variant="ghost" onClick={onValidate}>
              {t('ixbrl.readiness.rerun')}
            </Button>
          </>
        ) : (
          <Button size="sm" variant="secondary" onClick={onValidate} loading={validating} disabled={validating}>
            {validating ? t('ixbrl.validation.running') : t('ixbrl.actions.validate')}
          </Button>
        )}
      </div>
    </div>
  )
}
