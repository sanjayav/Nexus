type BadgeVariant = 'gray' | 'teal' | 'blue' | 'purple' | 'amber' | 'red' | 'green' | 'brand' | 'outline' | 'ink'

interface BadgeProps {
  variant?: BadgeVariant
  children: React.ReactNode
  className?: string
  dot?: boolean
  size?: 'sm' | 'md'
}

const variantStyles: Record<BadgeVariant, string> = {
  gray: 'bg-[var(--status-neutral-soft)] text-[var(--text-secondary)] ring-1 ring-inset ring-[var(--border-subtle)]',
  outline: 'bg-transparent text-[var(--text-secondary)] ring-1 ring-inset ring-[var(--border-default)]',
  teal: 'bg-[var(--color-brand-soft)] text-[var(--color-brand-strong)] ring-1 ring-inset ring-[var(--color-brand-line)]',
  brand:
    'bg-[var(--color-brand-soft)] text-[var(--color-brand-strong)] ring-1 ring-inset ring-[var(--color-brand-line)]',
  green:
    'bg-[var(--status-success-soft)] text-[var(--status-success)] ring-1 ring-inset ring-[var(--status-success-line)]',
  blue: 'bg-[var(--status-info-soft)] text-[var(--status-info)] ring-1 ring-inset ring-[var(--status-info-line)]',
  amber:
    'bg-[var(--status-warning-soft)] text-[var(--status-warning)] ring-1 ring-inset ring-[var(--status-warning-line)]',
  red: 'bg-[var(--status-danger-soft)] text-[var(--status-danger)] ring-1 ring-inset ring-[var(--status-danger-line)]',
  purple: 'bg-[var(--accent-purple-light)] text-[var(--accent-purple)]',
  ink: 'bg-[var(--bg-inverse)] text-[var(--sidebar-fg)]',
}

const dotColors: Record<BadgeVariant, string> = {
  gray: 'bg-[var(--text-quaternary)]',
  outline: 'bg-[var(--text-quaternary)]',
  teal: 'bg-[var(--color-signal)]',
  brand: 'bg-[var(--color-signal)]',
  green: 'bg-[var(--status-success)]',
  blue: 'bg-[var(--status-info)]',
  amber: 'bg-[var(--status-warning)]',
  red: 'bg-[var(--status-danger)]',
  purple: 'bg-[var(--accent-purple)]',
  ink: 'bg-[var(--sidebar-accent)]',
}

/**
 * Badge — a label (category, tag, count). 20 px, 12 px medium text (CJK
 * floor), never wraps (nowrap + keep-all) so 进行中 can't break as 进行/中.
 * For workflow statuses use `StatusPill`; for counts in nav use the sidebar.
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
