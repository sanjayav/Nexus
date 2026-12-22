import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'

/** One card frame for every home block: title, optional subtitle, one guarded link. */
export default function HomeCard({
  id,
  title,
  subtitle,
  link,
  actions,
  children,
  className = '',
  tone,
}: {
  id: string
  title: string
  subtitle?: ReactNode
  /** Already permission-checked by the caller. */
  link?: { to: string; label: string } | null
  actions?: ReactNode
  children: ReactNode
  className?: string
  /** A small status dot before the title (danger: something is late; brand: needs you). */
  tone?: 'danger' | 'brand'
}) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      data-home-block={id}
      className={`surface-paper flex min-w-0 scroll-mt-6 flex-col p-5 sm:p-6 ${className}`}
    >
      <header className="mb-4 flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <div className="min-w-0">
          <h2 id={`${id}-title`} className="type-h3 flex items-center gap-2 text-[var(--text-primary)]">
            {tone && (
              <span
                className="h-1.5 w-1.5 flex-shrink-0 rounded-full"
                style={{ background: tone === 'danger' ? 'var(--status-danger)' : 'var(--color-signal)' }}
                aria-hidden
              />
            )}
            {title}
          </h2>
          {subtitle && <p className="mt-0.5 text-small text-[var(--text-tertiary)]">{subtitle}</p>}
        </div>
        <div className="flex flex-shrink-0 items-center gap-2">
          {actions}
          {link && (
            <Link
              to={link.to}
              className="inline-flex min-h-[32px] items-center gap-1 rounded-[var(--radius-sm)] px-1 text-small font-medium text-[var(--text-link)] underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
            >
              {link.label}
              <ArrowRight className="h-3.5 w-3.5" aria-hidden />
            </Link>
          )}
        </div>
      </header>
      <div className="min-w-0 flex-1">{children}</div>
    </section>
  )
}

/** Compact inline empty line used inside cards. */
export function CardEmpty({ title, body }: { title: string; body?: string }) {
  return (
    <div className="rounded-[var(--radius-lg)] bg-[var(--bg-secondary)] px-4 py-6 text-center">
      <p className="text-small font-medium text-[var(--text-secondary)]">{title}</p>
      {body && <p className="mx-auto mt-1 max-w-[46ch] text-caption text-[var(--text-tertiary)]">{body}</p>}
    </div>
  )
}
