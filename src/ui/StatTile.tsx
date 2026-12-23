import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { type TickerFormat } from './NumberTicker'
import Sparkline from './Sparkline'
import { Skeleton } from './Skeleton'
import { DeltaChip, Figure, type LedgerDelta, type LedgerTone } from './StatLedger'

export interface StatTileProps {
  label: ReactNode
  value: number | string | null | undefined
  format?: TickerFormat
  precision?: number
  unit?: string
  /** Kept for call sites; a tile no longer carries a tone dot. Only `danger` / `warning` tint the sparkline. */
  tone?: LedgerTone
  delta?: LedgerDelta
  spark?: number[]
  hint?: ReactNode
  /** 16 px lucide icon, top-right, in the quiet grey (never coloured). */
  icon?: ReactNode
  to?: string
  onClick?: () => void
  loading?: boolean
  /** `lg` — hero figure (40/44). */
  size?: 'md' | 'lg'
  className?: string
}

/**
 * StatTile — one figure as its own bordered object (use StatLedger for a
 * strip of 3–6 that belong together). Small grey label, a serif tabular
 * figure with its unit at 0.7em, then an ink delta with an arrow or one quiet
 * line, and an optional sparkline. Flat: no dot, no shadow, no coloured icon.
 */
export default function StatTile({
  label,
  value,
  format,
  precision,
  unit,
  tone = 'neutral',
  delta,
  spark,
  hint,
  icon,
  to,
  onClick,
  loading = false,
  size = 'md',
  className = '',
}: StatTileProps) {
  const interactive = Boolean(to || onClick)
  const body = (
    <>
      <div className="flex items-start justify-between gap-3">
        <span className="min-w-0 truncate text-caption text-[var(--text-tertiary)]">{label}</span>
        {icon && <span className="flex-shrink-0 text-[var(--text-quaternary)] [&>svg]:h-4 [&>svg]:w-4">{icon}</span>}
      </div>
      <div className="mt-2 flex items-end justify-between gap-3">
        {loading ? (
          <Skeleton className="h-8 w-20" rounded="md" />
        ) : (
          <Figure value={value} format={format} precision={precision} unit={unit} size={size === 'lg' ? 'lg' : 'md'} />
        )}
        {spark && !loading && <Sparkline data={spark} color={sparkColor(tone)} className="mb-2" />}
      </div>
      {(delta || hint) && !loading && (
        <div className="mt-1.5 flex min-w-0 items-center gap-2 text-caption text-[var(--text-tertiary)]">
          {delta && <DeltaChip delta={delta} />}
          {delta?.label && <span className="truncate">{delta.label}</span>}
          {!delta && hint && <span className="truncate">{hint}</span>}
        </div>
      )}
    </>
  )
  const cls = `surface-paper block p-5 text-left min-w-0 ${interactive ? 'surface-interactive cursor-pointer' : ''} ${className}`
  if (to)
    return (
      <Link to={to} className={cls}>
        {body}
      </Link>
    )
  if (onClick)
    return (
      <button type="button" onClick={onClick} className={`${cls} w-full`}>
        {body}
      </button>
    )
  return <div className={cls}>{body}</div>
}

function sparkColor(tone: LedgerTone): string {
  if (tone === 'danger') return 'var(--status-danger)'
  if (tone === 'warning') return 'var(--status-warning)'
  return 'var(--text-secondary)'
}
