import type { ReactNode } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { dur, ease } from './motion'

export interface ProgressRingProps {
  /** Done so far, out of `max`. */
  value: number
  max?: number
  /** Outer diameter in px (default 72). */
  size?: number
  /** Stroke width in px (default size / 12). */
  thickness?: number
  /** Arc colour (CSS colour or var), default the signal leaf. */
  color?: string
  /** Track colour, default --bg-tertiary. */
  track?: string
  /** Accessible text ("3 of 7 setup steps done"). Without it the ring is decorative. */
  label?: string
  /** Centre content, e.g. "3/7" (decorative — put the meaning in `label`). */
  children?: ReactNode
  /** Draw the arc in on mount (default true; skipped under reduced motion). */
  animate?: boolean
  className?: string
}

/** ProgressRing — a completed share drawn as a ring, optionally with a figure in the middle. */
export default function ProgressRing({
  value,
  max = 1,
  size = 72,
  thickness,
  color = 'var(--text-primary)',
  track = 'var(--bg-tertiary)',
  label,
  children,
  animate = true,
  className = '',
}: ProgressRingProps) {
  const reduce = useReducedMotion()
  const stroke = thickness ?? Math.max(2, Math.round(size / 12))
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const pct = max <= 0 ? 0 : Math.min(1, Math.max(0, value / max))
  const mid = size / 2
  return (
    <figure
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={`relative m-0 flex-shrink-0 ${className}`}
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden>
        <circle cx={mid} cy={mid} r={r} fill="none" stroke={track} strokeWidth={stroke} />
        <motion.circle
          cx={mid}
          cy={mid}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${c} ${c}`}
          initial={reduce || !animate ? false : { strokeDashoffset: c }}
          animate={{ strokeDashoffset: c - pct * c }}
          transition={{ duration: dur.draw, ease: ease.out }}
          transform={`rotate(-90 ${mid} ${mid})`}
          data-testid="progress-ring-arc"
        />
      </svg>
      {children !== undefined && (
        <span aria-hidden className="absolute inset-0 flex items-center justify-center">
          {children}
        </span>
      )}
    </figure>
  )
}
