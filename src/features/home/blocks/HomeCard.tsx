import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'

/**
 * One frame for every home block: a hairline, the title, an optional
 * subtitle and one guarded link. Not a card: blocks sit on the canvas and are
 * separated by whitespace and that single hairline.
 */
export default function HomeCard({
  id,
  title,
  subtitle,
  link,
  actions,
  children,
  className = '',
}: {
  id: string
  title: string
  subtitle?: ReactNode
  /** Already permission-checked by the caller. */
  link?: { to: string; label: string } | null
  actions?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      data-home-block={id}
      className={`flex min-w-0 scroll-mt-6 flex-col border-t border-[var(--border-default)] pt-5 ${className}`}
    >
      <header className="mb-4 flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <div className="min-w-0">
          <h2 id={`${id}-title`} className="type-h3 text-[var(--text-primary)]">
            {title}
          </h2>
          {subtitle && <p className="mt-0.5 text-small text-[var(--text-tertiary)]">{subtitle}</p>}
        </div>
        <div className="flex flex-shrink-0 items-center gap-2">
          {actions}
          {link && (
            <Link
              to={link.to}
              className="inline-flex h-control items-center gap-1 rounded-control px-1 text-small text-[var(--text-link)] underline-offset-4 hover:underline"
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

/** One quiet line (and an optional second) where a block has nothing to list. */
export function CardEmpty({ title, body }: { title: string; body?: string }) {
  return (
    <div>
      <p className="text-small text-[var(--text-secondary)]">{title}</p>
      {body && <p className="mt-0.5 max-w-[60ch] text-caption text-[var(--text-tertiary)]">{body}</p>}
    </div>
  )
}
