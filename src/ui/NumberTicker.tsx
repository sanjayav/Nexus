import { useMemo } from 'react'
import { useFmt, type Numeric } from '../lib/fmt'

/**
 * NumberTicker — a formatted figure, rendered at its final value (no roll:
 * figures in a reporting tool are read, not watched). Formatting goes through
 * `fmt` (locale-aware, 万/亿 when compact in zh).
 *
 * Inside a `.type-figure` the decimals and any trailing unit (%, 万, tCO₂e)
 * drop to 0.7em in the secondary colour, so the integer part carries the
 * figure. Screen readers get the formatted value once.
 *
 *   <NumberTicker value={14} format="percent" />
 *   <NumberTicker value={19373.4} format="compact" />
 *   <NumberTicker value={1937.3} format={(n) => f.exact(n, 'tCO2e')} />
 */
export type TickerFormat = 'number' | 'integer' | 'percent' | 'compact' | ((n: number) => string)

export interface NumberTickerProps {
  value: Numeric
  format?: TickerFormat
  /** Fraction digits for 'number' / 'percent'. */
  precision?: number
  className?: string
  /** Kept for call-site compatibility; the figure no longer animates. */
  rollOnMount?: boolean
  /** Accessible label override (defaults to the formatted value). */
  'aria-label'?: string
}

/** Leading sign + grouped integer digits · decimals · whatever follows (unit). */
const FIGURE = /^([+\-−]?[\d,\u00a0\u202f ]*\d)([.]\d+)?(.*)$/u

export default function NumberTicker({
  value,
  format = 'integer',
  precision,
  className = '',
  'aria-label': ariaLabel,
}: NumberTickerProps) {
  const f = useFmt()

  const text = useMemo(() => {
    const n = f.toNumber(value)
    if (n == null) return '—'
    if (typeof format === 'function') return format(n)
    switch (format) {
      case 'percent':
        return f.percent(n, { precision })
      case 'compact':
        return f.compact(n)
      case 'number':
        return f.number(n, { precision })
      default:
        return f.number(Math.round(n), { precision: 0 })
    }
  }, [value, format, precision, f])

  const parts = FIGURE.exec(text)

  return (
    <span className={`nx-ticker tabular-nums ${className}`} role="text" aria-label={ariaLabel ?? text}>
      {parts ? (
        <span aria-hidden>
          {parts[1]}
          {(parts[2] || parts[3]) && (
            <span className="figure-decimal">
              {parts[2]}
              {parts[3]}
            </span>
          )}
        </span>
      ) : (
        <span aria-hidden>{text}</span>
      )}
    </span>
  )
}
