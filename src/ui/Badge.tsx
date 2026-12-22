type BadgeVariant = 'gray' | 'teal' | 'blue' | 'purple' | 'amber' | 'red' | 'green' | 'brand' | 'outline' | 'ink'

interface BadgeProps {
  variant?: BadgeVariant
  children: React.ReactNode
  className?: string
  dot?: boolean
  size?: 'sm' | 'md'
}

const NEUTRAL = 'bg-[var(--bg-tertiary)] text-[var(--text-secondary)]'
const ACCENT = 'bg-[var(--color-accent-tint)] text-[var(--color-accent)]'

/**
 * The colour names are kept for call sites; they resolve onto the system's
 * five tones (neutral, accent, success, warning, danger). `teal`, `blue` and
 * `brand` are the accent; `purple` is neutral.
 */
const variantStyles: Record<BadgeVariant, string> = {
  gray: NEUTRAL,
  purple: NEUTRAL,
  outline: 'bg-transparent text-[var(--text-secondary)] ring-1 ring-inset ring-[var(--border-default)]',
  teal: ACCENT,
  brand: ACCENT,
  blue: ACCENT,
  green: 'bg-[var(--status-success-soft)] text-[var(--status-success)]',
  amber: 'bg-[var(--status-warning-soft)] text-[var(--status-warning)]',
  red: 'bg-[var(--status-danger-soft)] text-[var(--status-danger)]',
  ink: 'bg-[var(--bg-inverse)] text-[var(--sidebar-fg)]',
}

const dotColors: Record<BadgeVariant, string> = {
  gray: 'bg-[var(--text-quaternary)]',
  purple: 'bg-[var(--text-quaternary)]',
  outline: 'bg-[var(--text-quaternary)]',
  teal: 'bg-[var(--color-accent)]',
  brand: 'bg-[var(--color-accent)]',
  blue: 'bg-[var(--color-accent)]',
  green: 'bg-[var(--status-success)]',
  amber: 'bg-[var(--status-warning)]',
  red: 'bg-[var(--status-danger)]',
  ink: 'bg-[var(--sidebar-accent)]',
}

/**
 * Badge — a label (category, tag, count). 20 px, 12 px medium text (CJK
 * floor), soft fill with no outline, never wraps (nowrap + keep-all) so
 * 进行中 can't break as 进行/中. Reach for `gray` first: a coloured badge is
 * a status claim. For workflow statuses use `StatusPill`.
 */
export default function Badge({ variant = 'gray', children, className = '', dot = false, size = 'md' }: BadgeProps) {
  return (
    <span
      className={[
        'inline-flex items-center gap-1.5',
        size === 'sm' ? 'h-[18px] px-1.5' : 'h-5 px-2',
        'text-caption font-medium leading-none',
        'rounded-full whitespace-nowrap [word-break:keep-all]',
        variantStyles[variant],
        className,
      ].join(' ')}
    >
      {dot && <span className={`h-1.5 w-1.5 rounded-full ${dotColors[variant]}`} />}
      {children}
    </span>
  )
}
