import type { LucideIcon } from 'lucide-react'

export interface IconTileProps {
  icon: LucideIcon
  /** md 36 px (lists, cards) · lg 44 px (feature headers). */
  size?: 'md' | 'lg'
  /**
   * `neutral` (default) — quiet hairline square (source systems, services).
   * `muted` — same, dimmed (not configured / off).
   * `brand` — leaf tint (a chosen file, a positive state).
   * `ink` — solid ink (the live / active option).
   */
  tone?: 'neutral' | 'muted' | 'brand' | 'ink'
  className?: string
}

const TONE = {
  neutral: 'border border-[var(--border-subtle)] bg-[var(--bg-secondary)] text-[var(--text-secondary)]',
  muted: 'border border-[var(--border-subtle)] bg-[var(--bg-secondary)] text-[var(--text-tertiary)]',
  brand: 'bg-[var(--color-brand-soft)] text-[var(--color-brand)]',
  ink: 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)]',
} as const

/** IconTile — the square glyph that identifies a thing (source system, service, file type). Decorative. */
export default function IconTile({ icon: Icon, size = 'md', tone = 'neutral', className = '' }: IconTileProps) {
  const box = size === 'lg' ? 'h-11 w-11 rounded-[var(--radius-lg)]' : 'h-9 w-9 rounded-[var(--radius-md)]'
  return (
    <span aria-hidden className={`${box} ${TONE[tone]} flex flex-shrink-0 items-center justify-center ${className}`}>
      <Icon className={size === 'lg' ? 'h-5 w-5' : 'h-4 w-4'} />
    </span>
  )
}
