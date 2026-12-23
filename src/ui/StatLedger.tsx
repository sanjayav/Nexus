import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowDown, ArrowUp, Minus } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import NumberTicker, { type TickerFormat } from './NumberTicker'
import Sparkline from './Sparkline'
import { useFmt } from '../lib/fmt'
import { Skeleton } from './Skeleton'

/**
 * StatLedger — the figure strip. No box and no tiles: figures sit on the page
 * surface between a hairline above and below, separated by hairline rules.
 * Each cell is a small grey label, a serif tabular figure (unit and decimals
 * at 0.7em in the secondary colour), then an optional ink delta with an arrow
 * or one quiet line, and an optional sparkline.
 *
 *   <StatLedger items={[
 *     { id: 'open', label: t('…open'), value: 17, to: '/my-tasks' },
 *     { id: 'scope1', label: t('…scope1'), value: 19373.4, format: 'number', precision: 1, unit: 'tCO₂e',
 *       delta: { value: -3.2, percent: true, label: t('…vsLastYear') }, spark: [21, 20, 20, 19] },
 *     { id: 'anomalies', label: t('…critical'), value: 1, tone: 'danger' },
 *     { id: 'chain', label: t('…hashChain'), value: t('…verified') },
 *   ]} />
 *
 * Tone: only `danger` and `warning` show (a 6 px dot before the label), for a
 * figure that needs attention. Deltas are never red or green: red means "up"
 * in mainland markets, so direction is a sign and an arrow in ink.
 *
 * Responsive: 2 columns below `md`, one row from `md` (up to 6 items).
 */
export type LedgerTone = 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'brand'

export interface LedgerDelta {
  value: number
  /** Treat value as a percentage change. */
  percent?: boolean
  /** Which direction is good. Kept for call sites; it no longer colours the delta. */
  goodWhen?: 'up' | 'down' | 'neutral'
  /** Context, e.g. "vs last week". */
  label?: string
}

export interface StatLedgerItem {
  id: string
  label: ReactNode
  /** Numbers are formatted through `fmt`; strings render as-is (e.g. "Verified"). */
  value: number | string | null | undefined
  format?: TickerFormat
  precision?: number
  /** Unit after the figure, e.g. "tCO₂e" or "%". */
  unit?: string
  tone?: LedgerTone
  delta?: LedgerDelta
  /** Real series behind the figure; renders a 48×16 sparkline. */
  spark?: number[]
  /** One quiet line under the figure. */
  hint?: ReactNode
  to?: string
  onClick?: () => void
  /** Per-item loading (renders a skeleton figure). */
  loading?: boolean
}

export interface StatLedgerProps {
  items: StatLedgerItem[]
  /** Whole-strip loading. */
  loading?: boolean
  /**
   * Drop the left padding of the first column so the first label and figure
   * line up with the heading above the strip. Use on the page canvas; leave
   * off inside a padded panel.
   */
  flush?: boolean
  className?: string
  'aria-label'?: string
}

const ATTENTION: Partial<Record<LedgerTone, string>> = {
  warning: 'var(--status-warning)',
  danger: 'var(--status-danger)',
}

const COLS: Record<number, string> = {
  1: 'md:grid-cols-1',
  2: 'md:grid-cols-2',
  3: 'md:grid-cols-3',
  4: 'md:grid-cols-4',
  5: 'md:grid-cols-5',
  6: 'md:grid-cols-6',
}

export default function StatLedger({
  items,
  loading = false,
  flush = false,
  className = '',
  'aria-label': ariaLabel,
}: StatLedgerProps) {
  const n = Math.min(Math.max(items.length, 1), 6)
  // When any cell carries a footnote (delta or hint), every cell reserves that
  // line so figures and footnotes sit on the same baselines across the strip.
  const footnoteRow = items.some((i) => Boolean(i.delta || i.hint))
  return (
    <section
      aria-label={ariaLabel}
      className={`overflow-hidden border-y border-[var(--border-default)] bg-[var(--border-subtle)] ${className}`}
    >
      <div className={`grid grid-cols-2 ${COLS[n]} gap-px`}>
        {items.map((it) => (
          <LedgerCell key={it.id} item={it} loading={loading || it.loading} footnoteRow={footnoteRow} flush={flush} />
        ))}
        {/* Fill the trailing cell on odd counts in the 2-col mobile grid. */}
        {items.length % 2 === 1 && <div className="bg-[var(--bg-primary)] md:hidden" aria-hidden />}
      </div>
    </section>
  )
}

function LedgerCell({
  item,
  loading,
  footnoteRow,
  flush,
}: {
  item: StatLedgerItem
  loading?: boolean
  footnoteRow: boolean
  flush: boolean
}) {
  const attention = ATTENTION[item.tone ?? 'neutral']
  const interactive = Boolean(item.to || item.onClick)
  const body = (
    <>
      <div className="flex min-w-0 items-center gap-1.5 text-caption text-[var(--text-tertiary)]">
        {attention && (
          <span className="h-1.5 w-1.5 flex-shrink-0 rounded-full" style={{ background: attention }} aria-hidden />
        )}
        <span className="truncate">{item.label}</span>
      </div>
      <div className="mt-2 flex min-w-0 items-end justify-between gap-3">
        {loading ? (
          <Skeleton className="h-8 w-16" rounded="md" />
        ) : (
          <Figure value={item.value} format={item.format} precision={item.precision} unit={item.unit} />
        )}
        {item.spark && !loading && (
          <Sparkline data={item.spark} color={attention ?? 'var(--text-secondary)'} className="mb-2" />
        )}
      </div>
      {footnoteRow && (
        <div
          className="mt-auto flex min-h-[20px] min-w-0 items-center gap-2 pt-1.5 text-caption text-[var(--text-tertiary)]"
          data-ledger-footnote
        >
          {!loading && item.delta && <DeltaChip delta={item.delta} />}
          {!loading && item.delta?.label && <span className="truncate">{item.delta.label}</span>}
          {!loading && !item.delta && item.hint && <span className="truncate">{item.hint}</span>}
        </div>
      )}
    </>
  )

  const cellClass =
    'relative flex flex-col text-left bg-[var(--bg-primary)] px-4 py-4 sm:px-5 min-w-0 ' +
    (flush ? 'max-md:odd:!pl-0 md:first:!pl-0 ' : '') +
    (interactive
      ? 'transition-colors duration-micro ease-out hover:bg-[var(--bg-subtle)] focus-visible:relative focus-visible:z-10 cursor-pointer'
      : '')

  if (item.to) {
    return (
      <Link to={item.to} className={cellClass}>
        {body}
      </Link>
    )
  }
  if (item.onClick) {
    return (
      <button type="button" onClick={item.onClick} className={`${cellClass} w-full`}>
        {body}
      </button>
    )
  }
  return <div className={cellClass}>{body}</div>
}

const FIGURE_SIZE = {
  md: { number: 'text-[28px] leading-[34px]', text: 'text-[20px] leading-[34px]' },
  lg: { number: 'text-[34px] leading-[44px] sm:text-[40px]', text: 'text-[26px] leading-[44px]' },
} as const

/**
 * Figure — the serif tabular number used by StatLedger and StatTile, with its
 * unit at 0.7em in the secondary colour. Strings render in the same face,
 * one step smaller.
 */
export function Figure({
  value,
  format,
  precision,
  unit,
  size = 'md',
  className = '',
}: {
  value: number | string | null | undefined
  format?: TickerFormat
  precision?: number
  unit?: string
  size?: 'md' | 'lg'
  className?: string
}) {
  const dims = FIGURE_SIZE[size]
  return (
    <span
      className={`type-figure flex min-w-0 items-baseline gap-1 text-[var(--text-primary)] ${typeof value === 'number' ? dims.number : dims.text} ${className}`}
    >
      {typeof value === 'number' ? (
        <NumberTicker value={value} format={format} precision={precision} />
      ) : (
        <span className="truncate">{value ?? '—'}</span>
      )}
      {unit && <span className="figure-minor whitespace-nowrap">{unit}</span>}
    </span>
  )
}

/**
 * DeltaChip — a change against a baseline: arrow + signed value, in ink.
 * Never red or green (colour conventions for up/down differ by market).
 */
export function DeltaChip({ delta }: { delta: LedgerDelta }) {
  const f = useFmt()
  const { t } = useTranslation()
  const dir = delta.value > 0 ? 'up' : delta.value < 0 ? 'down' : 'flat'
  const Icon = dir === 'up' ? ArrowUp : dir === 'down' ? ArrowDown : Minus
  return (
    <span
      className="inline-flex items-center gap-0.5 whitespace-nowrap text-caption font-medium tabular-nums text-[var(--text-primary)]"
      data-delta={dir}
      aria-label={dir === 'flat' ? t('ui.ledger.noChange') : undefined}
    >
      <Icon className="h-3 w-3 text-[var(--text-secondary)]" aria-hidden />
      {f.delta(delta.value, { percent: delta.percent })}
    </span>
  )
}
