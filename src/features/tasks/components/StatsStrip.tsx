import { motion } from 'framer-motion'
import { useTranslation } from 'react-i18next'
import { NumberTicker } from '../../../ui'
import { spring } from '../../../ui/motion'
import type { FilterState, TaskStats } from './shared'

interface StatsStripProps {
  stats: TaskStats
  filter: FilterState
  onChange: (f: FilterState) => void
}

/**
 * The stats strip: real counts that double as the list filter. A hairline
 * strip on the canvas; the active cell carries a sliding ink underline.
 * Overdue turns red only when something is overdue.
 */
export default function StatsStrip({ stats, filter, onChange }: StatsStripProps) {
  const { t } = useTranslation()
  const cells: Array<{ key: FilterState; label: string; value: number; danger?: boolean; hint?: string }> = [
    { key: 'all', label: t('tasks.stats.total'), value: stats.total },
    {
      key: 'overdue',
      label: t('tasks.stats.overdue'),
      value: stats.overdue,
      danger: stats.overdue > 0,
    },
    { key: 'pending', label: t('tasks.stats.open'), value: stats.notStarted },
    {
      key: 'in_progress',
      label: t('tasks.stats.inProgress'),
      value: stats.inProgress + stats.returned,
      hint: stats.returned > 0 ? t('tasks.stats.returnedHint', { count: stats.returned }) : undefined,
    },
    { key: 'submitted', label: t('tasks.stats.submitted'), value: stats.submitted },
    {
      key: 'approved',
      label: t('tasks.stats.approved'),
      value: stats.approved,
      hint:
        stats.approvedThisWeek > 0 ? t('tasks.stats.approvedWeekHint', { count: stats.approvedThisWeek }) : undefined,
    },
  ]

  return (
    <div
      role="toolbar"
      aria-label={t('tasks.stats.filterAria')}
      className="overflow-hidden border-y border-[var(--border-default)]"
    >
      <div className="grid grid-cols-3 lg:grid-cols-6 gap-px bg-[var(--border-subtle)]">
        {cells.map((c) => {
          const active = filter === c.key
          return (
            <button
              key={c.key}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(c.key)}
              className="relative text-left bg-[var(--bg-primary)] hover:bg-[var(--bg-hover)] px-4 py-3 min-w-0 transition-colors duration-micro focus-visible:z-10"
            >
              <span
                className={`block truncate text-caption ${active ? 'text-[var(--text-primary)]' : 'text-[var(--text-tertiary)]'}`}
              >
                {c.label}
              </span>
              <span className="mt-1 flex items-baseline gap-2 min-w-0">
                <NumberTicker
                  value={c.value}
                  className={`type-h1 type-figure ${c.danger ? 'text-[var(--status-danger)]' : 'text-[var(--text-primary)]'}`}
                />
                {c.hint && <span className="text-caption text-[var(--text-tertiary)] truncate">{c.hint}</span>}
              </span>
              {active && (
                <motion.span
                  layoutId="tasks-filter-underline"
                  transition={spring.snappy}
                  aria-hidden
                  className="absolute left-0 right-0 bottom-0 h-0.5 bg-[var(--text-primary)]"
                />
              )}
            </button>
          )
        })}
      </div>
    </div>
  )
}
