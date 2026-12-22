export interface DeltaBarProps {
  /** Signed change, in the same unit as `cap` (usually percent). */
  value: number
  /** Magnitude at which the bar is full; larger values saturate (default 50). */
  cap?: number
  /** Fill colour (CSS colour or var), default a quiet neutral. */
  color?: string
  className?: string
}

/**
 * DeltaBar — a diverging bar around a zero line: decreases extend left,
 * increases right. Decorative (aria-hidden): always print the exact number
 * beside it.
 */
export default function DeltaBar({
  value,
  cap = 50,
  color = 'var(--text-quaternary)',
  className = 'w-24',
}: DeltaBarProps) {
  const half = cap <= 0 ? 0 : (Math.min(Math.abs(value), cap) / cap) * 50
  return (
    <span className={`relative block h-2 flex-shrink-0 ${className}`} aria-hidden data-testid="delta-bar">
      <span className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-[var(--border-strong)]" />
      <span
        className="absolute top-0 h-full rounded-[2px]"
        style={{ background: color, width: `${half}%`, left: value >= 0 ? '50%' : `${50 - half}%` }}
      />
    </span>
  )
}
