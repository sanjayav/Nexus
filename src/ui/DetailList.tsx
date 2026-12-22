import type { ReactNode } from 'react'

export interface DetailItem {
  id: string
  label: ReactNode
  value: ReactNode
  /** Numbers and codes: tabular figures, primary ink. */
  strong?: boolean
  mono?: boolean
  /** Span both columns (long text). */
  wide?: boolean
}

/**
 * DetailList — two-column label/value list for detail sheets (a <dl>).
 * Empty values are left out by the caller; `wide` spans both columns.
 */
export interface DetailListProps {
  items: DetailItem[]
  className?: string
}

export default function DetailList({ items, className = '' }: DetailListProps) {
  return (
    <dl className={`grid grid-cols-2 gap-x-6 gap-y-4 ${className}`}>
      {items.map((it) => (
        <div key={it.id} className={`min-w-0 ${it.wide ? 'col-span-2' : ''}`}>
          <dt className="text-caption text-[var(--text-tertiary)]">{it.label}</dt>
          <dd
            className={`mt-0.5 break-words text-small ${it.strong ? 'font-medium tabular-nums text-[var(--text-primary)]' : 'text-[var(--text-secondary)]'} ${it.mono ? 'font-mono' : ''}`}
          >
            {it.value}
          </dd>
        </div>
      ))}
    </dl>
  )
}
