import { Archive, CheckCircle2, Hash, Lock, PlayCircle } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { periodDisplayLabel } from '../../../lib/periodLabel'
import type { ReportingPeriod } from '../../../lib/api/org'
import { useFmt } from '../../../lib/fmt'
import { Button, NumberTicker, StatusPill, Tooltip } from '../../../ui'
import { ACTION_KEY, NEXT_STATUS, STATUS_TONE, daysUntil, frameworkCode, type PeriodStatus } from './lifecycle'
import PeriodLifecycle from './PeriodLifecycle'

const ACTION_ICON: Record<PeriodStatus, ReactNode> = {
  setup: <PlayCircle className="h-4 w-4" aria-hidden />,
  active: <PlayCircle className="h-4 w-4" aria-hidden />,
  locked: <Lock className="h-4 w-4" aria-hidden />,
  published: <CheckCircle2 className="h-4 w-4" aria-hidden />,
  archived: <Archive className="h-4 w-4" aria-hidden />,
}

/**
 * The lead element: the cycle people are working in, with its full
 * lifecycle, the days left to the submission deadline and the one next step.
 */
export default function PeriodLead({
  period: p,
  busy,
  onTransition,
}: {
  period: ReportingPeriod
  busy: boolean
  onTransition: (status: PeriodStatus) => void
}) {
  const { t, i18n } = useTranslation()
  const f = useFmt()
  const next = NEXT_STATUS[p.status]
  const tone = STATUS_TONE[p.status]
  const days = daysUntil(p.submission_deadline)
  const finished = p.status === 'published' || p.status === 'archived'
  const late = days != null && days < 0 && !finished

  return (
    <section aria-labelledby={`period-${p.id}`} className="surface-paper overflow-hidden">
      <div className="p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <p className="text-caption text-[var(--text-tertiary)]">{t('periods.lead.eyebrow')}</p>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <h2 id={`period-${p.id}`} className="type-h2 text-[var(--text-primary)]">
                {periodDisplayLabel(p.label, i18n.language)}
              </h2>
              <StatusPill tone={tone.tone} dot={tone.dot}>
                {t(`periods.status.${p.status}`)}
              </StatusPill>
            </div>
            <p className="mt-1 text-small text-[var(--text-secondary)]">
              {next ? t(`periods.next.${p.status}`) : t('periods.card.archivedNote')}
            </p>
          </div>
          {next && (
            <Button
              className="flex-shrink-0"
              onClick={() => onTransition(next)}
              loading={busy}
              disabled={busy}
              icon={busy ? undefined : ACTION_ICON[next]}
            >
              {t(`periods.actions.${ACTION_KEY[next]}`)}
            </Button>
          )}
        </div>
        <div className="mt-7">
          <PeriodLifecycle period={p} size="lg" />
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-px border-t border-[var(--border-subtle)] bg-[var(--border-subtle)] md:grid-cols-4">
        <div className="col-span-2 bg-[var(--bg-primary)] px-5 py-4 sm:px-6 md:col-span-1">
          <dt className="flex items-center gap-2 text-caption text-[var(--text-tertiary)]">
            <span
              aria-hidden
              className={`h-1.5 w-1.5 rounded-full ${late ? 'bg-[var(--status-danger)]' : days != null && days <= 14 && !finished ? 'bg-[var(--status-warning)]' : 'bg-[var(--text-quaternary)]'}`}
            />
            {late ? t('periods.lead.daysLate') : t('periods.lead.daysLeft')}
          </dt>
          <dd className="mt-1.5 flex items-baseline gap-1.5">
            {days == null || finished ? (
              <span className="type-h1 type-figure text-[var(--text-quaternary)]">—</span>
            ) : (
              <>
                <NumberTicker value={Math.abs(days)} className="type-h1 type-figure text-[var(--text-primary)]" />
                <span className="text-small text-[var(--text-tertiary)]">
                  {t('periods.lead.daysUnit', { count: Math.abs(days) })}
                </span>
              </>
            )}
          </dd>
          <dd className="mt-0.5 text-caption text-[var(--text-tertiary)]">
            {p.submission_deadline
              ? t('periods.lead.deadlineOn', { date: f.date(p.submission_deadline) })
              : t('periods.lead.noDeadline')}
          </dd>
        </div>
        <Fact
          label={t('periods.card.cutoff')}
          value={p.data_cutoff ? f.date(p.data_cutoff) : t('periods.lead.notSet')}
        />
        <Fact
          label={t('periods.lead.window')}
          value={
            p.start_date || p.end_date
              ? t('periods.lead.range', {
                  from: p.start_date ? f.date(p.start_date) : '—',
                  to: p.end_date ? f.date(p.end_date) : '—',
                })
              : t('periods.lead.notSet')
          }
        />
        <Fact
          label={t('periods.lead.framework')}
          value={t('periods.lead.frameworkValue', { framework: frameworkCode(p.framework_id), year: p.year })}
        />
      </dl>

      {(p.locked_at || p.published_at) && (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-5 py-3 text-caption text-[var(--text-tertiary)] sm:px-6">
          {p.locked_at && (
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <Lock className="h-3.5 w-3.5" aria-hidden />
              {t('periods.card.lockedAt', { date: f.dateTime(p.locked_at) })}
            </span>
          )}
          {p.published_at && (
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[var(--color-brand)]">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
              {t('periods.card.publishedAt', { date: f.dateTime(p.published_at) })}
            </span>
          )}
          {p.publish_hash && (
            <Tooltip content={p.publish_hash}>
              <span className="inline-flex min-w-0 items-center gap-1.5">
                <Hash className="h-3.5 w-3.5 flex-shrink-0" aria-label={t('periods.card.hash')} />
                <span className="max-w-[24ch] truncate font-mono">{p.publish_hash}</span>
              </span>
            </Tooltip>
          )}
        </div>
      )}
    </section>
  )
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 bg-[var(--bg-primary)] px-5 py-4 sm:px-6">
      <dt className="truncate text-caption text-[var(--text-tertiary)]">{label}</dt>
      <dd className="mt-1.5 truncate text-small font-medium tabular-nums text-[var(--text-primary)]">{value}</dd>
    </div>
  )
}
