import { motion, useReducedMotion } from 'framer-motion'
import type { ReactNode } from 'react'
import { dur, ease } from './motion'

type Tone = 'brand' | 'success' | 'warning' | 'danger' | 'info' | 'neutral' | 'ink'

const FILL: Record<Tone, string> = {
  brand: 'var(--text-primary)',
  success: 'var(--status-success)',
  warning: 'var(--status-warning)',
  danger: 'var(--status-danger)',
  info: 'var(--status-info)',
  neutral: 'var(--text-quaternary)',
  ink: 'var(--text-primary)',
}

export interface ProgressProps {
  /** 0–100 */
  value: number
  tone?: Tone
  size?: 'xs' | 'sm' | 'md'
  /** Accessible name (required when no visible label sits next to it). */
  label?: string
  className?: string
}

/**
 * Progress — a thin track whose fill grows once with scaleX (GPU).
 * role=progressbar with aria-valuenow. The default fill is ink (`brand` and
 * `ink` are the same); use a status tone only when the bar IS the status.
 * Reduced motion renders the final width.
 */
export function Progress({ value, tone = 'ink', size = 'sm', label, className = '' }: ProgressProps) {
  const reduce = useReducedMotion()
  const pct = Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0))
  const h = size === 'xs' ? 'h-1' : size === 'md' ? 'h-2' : 'h-1.5'
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={Math.round(pct)}
      aria-valuemin={0}
      aria-valuemax={100}
      className={`relative w-full overflow-hidden rounded-full bg-[var(--bg-tertiary)] ${h} ${className}`}
    >
      <motion.span
        className="absolute inset-0 rounded-full"
        style={{ background: FILL[tone], transformOrigin: '0% 50%' }}
        initial={reduce ? false : { scaleX: 0 }}
        animate={{ scaleX: pct / 100 }}
        transition={{ duration: dur.draw, ease: ease.out }}
      />
    </div>
  )
}

export interface MeterProps extends Omit<ProgressProps, 'tone'> {
  /** Left label (e.g. "Indicators collected"). */
  caption?: ReactNode
  /** Right value text (e.g. "412 / 701"). Defaults to the percentage. */
  valueText?: ReactNode
  /** Explicit tone, or derived: ink while in progress, success at 100. */
  tone?: Tone
}

/** Meter — Progress with a caption row: label left, value right (tabular). */
export function Meter({ value, caption, valueText, tone, size = 'sm', label, className = '' }: MeterProps) {
  const pct = Math.max(0, Math.min(100, value))
  const derived: Tone = tone ?? (pct >= 100 ? 'success' : 'ink')
  return (
    <div className={className}>
      {(caption || valueText !== undefined) && (
        <div className="mb-1.5 flex items-baseline justify-between gap-3 text-caption">
          <span className="truncate text-[var(--text-secondary)]">{caption}</span>
          <span className="tabular-nums font-medium text-[var(--text-primary)]">
            {valueText ?? `${Math.round(pct)}%`}
          </span>
        </div>
      )}
      <Progress
        value={pct}
        tone={derived}
        size={size}
        label={label ?? (typeof caption === 'string' ? caption : undefined)}
      />
    </div>
  )
}

export default Progress
