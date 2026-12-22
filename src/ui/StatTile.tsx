import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import NumberTicker, { type TickerFormat } from './NumberTicker'
import Sparkline from './Sparkline'
import { Skeleton } from './Skeleton'
import { DeltaChip, type LedgerDelta, type LedgerTone } from './StatLedger'

const DOT: Record<LedgerTone, string> = {
  neutral: 'var(--text-quaternary)',
  success: 'var(--status-success)',
  warning: 'var(--status-warning)',
  danger: 'var(--status-danger)',
  info: 'var(--status-info)',
  brand: 'var(--color-signal)',
}

export interface StatTileProps {
  label: ReactNode
  value: number | string | null | undefined
  format?: TickerFormat
  precision?: number
  unit?: string
  tone?: LedgerTone
  delta?: LedgerDelta
  spark?: number[]
  hint?: ReactNode
  /** 16 px lucide icon, top-right. */
  icon?: ReactNode
  to?: string
  onClick?: () => void
  loading?: boolean
  /** `lg` — executive hero figure (40/44). */
  size?: 'md' | 'lg'
  className?: string
}

/**
 * StatTile — one KPI as its own card (use StatLedger for a strip of 3–6 that
 * belong together). Caption with a tone dot, a large tabular figure that
 * rolls in, then a delta chip / hint and an optional sparkline.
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
  const figure =
    size === 'lg' ? 'text-[34px] sm:text-[40px] leading-[44px]' : 'text-[26px] sm:text-[30px] leading-[36px]'
  const body = (
    <>
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2 text-small font-medium text-[var(--text-secondary)]">
          <span className="h-1.5 w-1.5 flex-shrink-0 rounded-full" style={{ background: DOT[tone] }} aria-hidden />
          <span className="truncate">{label}</span>
        </div>
        {icon && <span className="flex-shrink-0 text-[var(--text-quaternary)] [&>svg]:h-4 [&>svg]:w-4">{icon}</span>}
      </div>
      <div className="mt-3 flex items-end justify-between gap-3">
        <span className="flex min-w-0 items-baseline gap-1.5">
          {loading ? (
            <Skeleton className="h-8 w-20" rounded="md" />
          ) : typeof value === 'number' ? (
            <NumberTicker
              value={value}
              format={format}
              precision={precision}
              className={`type-figure ${figure} text-[var(--text-primary)]`}
            />
          ) : (
            <span
              className={`type-figure ${size === 'lg' ? 'text-[28px]' : 'text-[22px]'} leading-[36px] text-[var(--text-primary)] truncate`}
            >
              {value ?? '—'}
            </span>
          )}
          {unit && !loading && (
            <span className="whitespace-nowrap text-small font-medium text-[var(--text-tertiary)]">{unit}</span>
          )}
        </span>
        {spark && !loading && (
          <Sparkline data={spark} color={DOT[tone === 'neutral' ? 'brand' : tone]} className="mb-2" />
        )}
      </div>
      {(delta || hint) && !loading && (
        <div className="mt-2 flex min-w-0 items-center gap-2 text-caption text-[var(--text-tertiary)]">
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
