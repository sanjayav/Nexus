import { motion } from 'framer-motion'
import { useTranslation } from 'react-i18next'
import { periodDisplayLabel } from '../../../lib/periodLabel'
import type { ReportingPeriod } from '../../../lib/api/org'
import { useFmt } from '../../../lib/fmt'
import { Button, StatusPill } from '../../../ui'
import { stagger } from '../../../ui/motion'
import { ACTION_KEY, NEXT_STATUS, STATUS_TONE, frameworkCode, type PeriodStatus } from './lifecycle'
import PeriodLifecycle from './PeriodLifecycle'

/** Every other cycle for the framework: one row each with its lifecycle and next step. */
export default function PeriodList({
  periods,
  busyId,
  onTransition,
}: {
  periods: ReportingPeriod[]
  busyId: string | null
  onTransition: (p: ReportingPeriod, status: PeriodStatus) => void
}) {
  const { t, i18n } = useTranslation()
  const f = useFmt()
  return (
    <motion.ul
      {...stagger.container()}
      className="surface-paper divide-y divide-[var(--border-subtle)] overflow-hidden"
    >
      {periods.map((p) => {
        const next = NEXT_STATUS[p.status]
        const tone = STATUS_TONE[p.status]
        const busy = busyId === p.id
        return (
          <motion.li
            key={p.id}
            {...stagger.item}
            aria-labelledby={`period-${p.id}`}
            className="grid grid-cols-1 items-center gap-x-6 gap-y-3 px-5 py-4 md:grid-cols-[minmax(0,1fr)_200px_minmax(0,220px)_128px]"
          >
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 id={`period-${p.id}`} className="type-h3 truncate text-[var(--text-primary)]">
                  {periodDisplayLabel(p.label, i18n.language)}
                </h3>
                <StatusPill size="sm" tone={tone.tone} dot={tone.dot}>
                  {t(`periods.status.${p.status}`)}
                </StatusPill>
              </div>
              <p className="mt-0.5 truncate text-caption text-[var(--text-tertiary)]">
                {t('periods.lead.frameworkValue', { framework: frameworkCode(p.framework_id), year: p.year })}
              </p>
            </div>
            <PeriodLifecycle period={p} />
            <p className="min-w-0 truncate text-caption tabular-nums text-[var(--text-secondary)]">
              {p.published_at
                ? t('periods.card.publishedAt', { date: f.date(p.published_at) })
                : p.submission_deadline
                  ? t('periods.lead.deadlineOn', { date: f.date(p.submission_deadline) })
                  : t('periods.lead.noDeadline')}
            </p>
            <div className="flex justify-start md:justify-end">
              {next ? (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => onTransition(p, next)}
                  loading={busy}
                  disabled={busy}
                >
                  {t(`periods.actions.${ACTION_KEY[next]}`)}
                </Button>
              ) : (
                <span className="text-caption text-[var(--text-tertiary)]">{t('periods.list.readOnly')}</span>
              )}
            </div>
          </motion.li>
        )
      })}
    </motion.ul>
  )
}
