import { useId, type ReactNode } from 'react'
import { LayoutGroup, motion } from 'framer-motion'
import { spring } from './motion'

export interface SegmentOption<V extends string = string> {
  value: V
  label: ReactNode
  /** Leading icon (14 px lucide). */
  icon?: ReactNode
  /** Accessible name when the label is icon-only. */
  ariaLabel?: string
  disabled?: boolean
  /** Quiet count after the label ("Certificates 12"). */
  count?: number
}

export interface SegmentedControlProps<V extends string = string> {
  options: SegmentOption<V>[]
  value: V
  onChange: (value: V) => void
  size?: 'sm' | 'md'
  /** Stretch segments to fill the width. */
  fullWidth?: boolean
  'aria-label'?: string
  className?: string
}

/**
 * SegmentedControl — a single choice among 2–5 options (view mode, period,
 * unit). A radiogroup: arrow keys move and select. The thumb slides with a
 * shared layoutId (snappy spring); reduced motion swaps it instantly.
 */
export default function SegmentedControl<V extends string = string>({
  options,
  value,
  onChange,
  size = 'md',
  fullWidth = false,
  'aria-label': ariaLabel,
  className = '',
}: SegmentedControlProps<V>) {
  const group = useId()
  const enabled = options.filter((o) => !o.disabled)

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].includes(e.key)) return
    e.preventDefault()
    const i = enabled.findIndex((o) => o.value === value)
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1
    const next = enabled.at((i + step + enabled.length) % enabled.length)
    if (!next) return
    onChange(next.value)
    const el = (e.currentTarget as HTMLElement).querySelector<HTMLElement>(`[data-value="${CSS.escape(next.value)}"]`)
    el?.focus()
  }

  return (
    <LayoutGroup id={group}>
      <div
        role="radiogroup"
        aria-label={ariaLabel}
        onKeyDown={onKeyDown}
        className={`${fullWidth ? 'flex w-full' : 'inline-flex'} items-center gap-0.5 rounded-control bg-[var(--bg-tertiary)] p-0.5 ${className}`}
      >
        {options.map((o) => {
          const active = o.value === value
          return (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={active}
              aria-label={o.ariaLabel}
              data-value={o.value}
              disabled={o.disabled}
              tabIndex={active ? 0 : -1}
              onClick={() => onChange(o.value)}
              className={`relative inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-[var(--radius-xs)] font-medium transition-colors duration-micro ease-out cursor-pointer disabled:cursor-not-allowed disabled:opacity-40
                ${size === 'sm' ? 'h-6 px-2 text-caption' : 'h-7 px-3 text-small'} ${fullWidth ? 'flex-1' : ''}
                ${active ? 'text-[var(--text-primary)]' : 'text-[var(--text-tertiary)] hover:text-[var(--text-primary)]'}`}
            >
              {active && (
                <motion.span
                  layoutId="segment-thumb"
                  transition={spring.snappy}
                  aria-hidden
                  className="absolute inset-0 rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-primary)]"
                />
              )}
              {o.icon && <span className="relative inline-flex [&>svg]:h-3.5 [&>svg]:w-3.5">{o.icon}</span>}
              {o.label !== undefined && o.label !== null && o.label !== '' && (
                <span className="relative">{o.label}</span>
              )}
              {o.count !== undefined && (
                <span className="relative tabular-nums text-[var(--text-tertiary)]">{o.count}</span>
              )}
            </button>
          )
        })}
      </div>
    </LayoutGroup>
  )
}
