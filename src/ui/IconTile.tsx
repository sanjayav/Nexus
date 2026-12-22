import type { LucideIcon } from 'lucide-react'

export interface IconTileProps {
  icon: LucideIcon
  /** md 32 px (lists, cards) · lg 40 px (feature headers). */
  size?: 'md' | 'lg'
  /**
   * `neutral` (default) — quiet hairline square (source systems, services).
   * `muted` — same, dimmed (not configured / off).
   * `brand` — accent tint (a chosen file, the selected option).
   * `ink` — solid ink (the live / active option).
   */
  tone?: 'neutral' | 'muted' | 'brand' | 'ink'
  className?: string
}

const TONE = {
  neutral: 'border border-[var(--border-subtle)] bg-[var(--bg-secondary)] text-[var(--text-secondary)]',
  muted: 'border border-[var(--border-subtle)] bg-[var(--bg-secondary)] text-[var(--text-tertiary)]',
  brand: 'bg-[var(--color-accent-tint)] text-[var(--color-accent)]',
  ink: 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)]',
} as const

/** IconTile — the square glyph that identifies a thing (source system, service, file type). Decorative. */
export default function IconTile({ icon: Icon, size = 'md', tone = 'neutral', className = '' }: IconTileProps) {
  const box = size === 'lg' ? 'h-10 w-10 rounded-control' : 'h-8 w-8 rounded-control'
  return (
    <span aria-hidden className={`${box} ${TONE[tone]} flex flex-shrink-0 items-center justify-center ${className}`}>
      <Icon className={size === 'lg' ? 'h-5 w-5' : 'h-4 w-4'} />
    </span>
  )
}
