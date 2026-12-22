import type { ReactNode } from 'react'
import { motion } from 'framer-motion'
import { transition } from './motion'

export interface MeterRow {
  key: string
  label: string
  value: number
  /** `danger` paints the bar red (e.g. rows carrying critical flags). */
  tone?: 'default' | 'danger'
  /** Short qualifier before the number ("2 critical"). */
  note?: ReactNode
}

export interface MeterListProps {
  title: string
  /** Shown when there are no rows. */
  empty: string
  /** Largest first; bars scale to the first row. */
  rows: MeterRow[]
  className?: string
}

/**
 * MeterList — ranked counts as thin bars in one hue (red only for `danger`
 * rows), each labelled with the exact number so colour never carries the
 * meaning alone.
 */
export default function MeterList({ title, empty, rows, className = '' }: MeterListProps) {
  const max = Math.max(1, ...rows.map((r) => r.value))
  return (
    <section className={`surface-paper p-5 ${className}`} aria-label={title}>
      <h3 className="type-h3 mb-3 text-[var(--text-primary)]">{title}</h3>
      {rows.length === 0 ? (
        <p className="text-caption text-[var(--text-tertiary)]">{empty}</p>
      ) : (
        <ul className="space-y-2.5">
          {rows.map((r) => (
            <li key={r.key}>
              <div className="mb-1 flex items-baseline justify-between gap-3">
                <span className="truncate text-caption text-[var(--text-secondary)]">{r.label}</span>
                <span className="flex flex-shrink-0 items-center gap-2 tabular-nums">
                  {r.note ? (
                    <span
                      className={`text-caption font-medium ${r.tone === 'danger' ? 'text-[var(--status-danger)]' : 'text-[var(--text-tertiary)]'}`}
                    >
                      {r.note}
                    </span>
                  ) : null}
                  <span className="text-caption font-semibold text-[var(--text-primary)]">{r.value}</span>
                </span>
              </div>
              <div className="h-1 overflow-hidden rounded-full bg-[var(--bg-tertiary)]">
                <motion.div
                  className="h-full w-full origin-left rounded-full"
                  style={{ background: r.tone === 'danger' ? 'var(--status-danger)' : 'var(--chart-s2)' }}
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: r.value / max }}
                  transition={transition.slow}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
