import type { ReactElement } from 'react'
import { useTranslation } from 'react-i18next'
import { motion } from 'framer-motion'
import type { HomeDeadline, HomeResponse } from '../../../../shared/home'
import { useFmt } from '../../../lib/fmt'
import { StatTile } from '../../../ui'
import { stagger } from '../../../ui/motion'
import { completion, nextDeadline, type NextAction } from '../model'
import NextActionCard from './NextActionCard'

/**
 * Board and management: three big plain numbers — how much of the year's data
 * is approved, how long until the deadline, how far the report is — and one
 * action. No tables, no jargon.
 */
export default function ExecutiveLead({
  data,
  action,
  fallback,
}: {
  data: HomeResponse
  action: NextAction | null
  fallback: NextAction | null
}) {
  const { t } = useTranslation()
  const f = useFmt()
  const c = completion(data)
  const d = nextDeadline(data.deadlines)
  const report = data.summary?.report
  const label = (x: HomeDeadline) =>
    x.kind === 'internal' ? t('home.deadline.internal') : (x.title ?? t('home.deadline.exchange'))

  const tiles = [
    c && {
      id: 'approved',
      node: (
        <StatTile
          size="lg"
          label={t('home.exec.approved')}
          value={Math.round((c.approved / c.total) * 100)}
          format="percent"
          tone={c.overdue > 0 ? 'warning' : 'success'}
          hint={t('home.exec.approvedHint', { approved: c.approved, total: c.total })}
        />
      ),
    },
    d && {
      id: 'deadline',
      node: (
        <StatTile
          size="lg"
          label={d.daysLeft < 0 ? t('home.exec.daysLate') : t('home.exec.daysLeft')}
          value={Math.abs(d.daysLeft)}
          format="integer"
          tone={d.daysLeft < 0 ? 'danger' : d.daysLeft <= 30 ? 'warning' : 'neutral'}
          hint={
            <span data-deadline={d.kind}>
              {label(d)} · {f.date(d.date)}
            </span>
          }
        />
      ),
    },
    report && {
      id: 'report',
      node: report.signatures ? (
        <StatTile
          size="lg"
          label={t('home.exec.signatures')}
          value={`${report.signatures.signed} / ${report.signatures.required}`}
          tone="brand"
          hint={report.title}
        />
      ) : (
        <StatTile
          size="lg"
          label={t('home.exec.chapters')}
          value={`${report.sections.final} / ${report.sections.total}`}
          tone="brand"
          hint={report.title}
        />
      ),
    },
  ].filter((x): x is { id: string; node: ReactElement } => !!x)

  return (
    <div className="space-y-4" data-home-block="executive">
      {tiles.length > 0 && (
        <motion.div
          {...stagger.container()}
          className={`grid grid-cols-1 gap-4 ${tiles.length === 3 ? 'md:grid-cols-3' : tiles.length === 2 ? 'md:grid-cols-2' : ''}`}
        >
          {tiles.map((x) => (
            <motion.div key={x.id} {...stagger.item} className="min-w-0">
              {x.node}
            </motion.div>
          ))}
        </motion.div>
      )}
      <NextActionCard action={action ?? fallback} />
    </div>
  )
}
