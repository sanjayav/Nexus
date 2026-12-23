import type { ReactNode } from 'react'

export interface MeterRow {
  key: string
  label: string
  value: number
  /** `danger` colours the note (e.g. rows carrying critical flags). */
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
 * MeterList — ranked counts as plain hairline rows: label, an optional note
 * and the exact number in the figure face. No box and no bars: it sits in a
 * side rail and stays quiet; the order carries the ranking.
 */
export default function MeterList({ title, empty, rows, className = '' }: MeterListProps) {
  return (
    <section className={className} aria-label={title}>
      <h3 className="type-h3 text-[var(--text-primary)]">{title}</h3>
      {rows.length === 0 ? (
        <p className="mt-2 text-caption text-[var(--text-tertiary)]">{empty}</p>
      ) : (
        <ul className="mt-2 divide-y divide-[var(--border-subtle)]">
          {rows.map((r) => (
            <li key={r.key} className="flex min-h-[var(--row-h)] items-baseline justify-between gap-3 py-2">
              <span className="truncate text-small text-[var(--text-secondary)]">{r.label}</span>
              <span className="flex flex-shrink-0 items-baseline gap-2 tabular-nums">
                {r.note ? (
                  <span
                    className={`text-caption ${r.tone === 'danger' ? 'text-[var(--status-danger)]' : 'text-[var(--text-tertiary)]'}`}
                  >
                    {r.note}
                  </span>
                ) : null}
                <span className="font-figure text-body text-[var(--text-primary)]">{r.value}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
