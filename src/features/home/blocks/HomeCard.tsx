import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'

/** One card frame for every home block: title, optional count/subtitle, one guarded link. */
export default function HomeCard({
  id, title, subtitle, link, actions, children, className = '', tone,
}: {
  id: string
  title: string
  subtitle?: ReactNode
  /** Already permission-checked by the caller (see links.ts). */
  link?: { to: string; label: string } | null
  actions?: ReactNode
  children: ReactNode
  className?: string
  tone?: 'danger' | 'brand'
}) {
  const accent = tone === 'danger' ? 'border-l-[3px] border-l-[var(--status-danger)]' : tone === 'brand' ? 'border-l-[3px] border-l-[var(--color-brand)]' : ''
  return (
    <section aria-labelledby={`${id}-title`} data-home-block={id} className={`surface-paper p-4 sm:p-5 min-w-0 flex flex-col ${accent} ${className}`}>
      <header className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1 mb-3">
        <div className="min-w-0">
          <h2 id={`${id}-title`} className="type-h3 text-[var(--text-primary)]">{title}</h2>
          {subtitle && <p className="type-small text-[var(--text-tertiary)] mt-0.5">{subtitle}</p>}
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          {actions}
          {link && (
            <Link
              to={link.to}
              className="inline-flex items-center gap-1 min-h-[36px] px-1 type-small font-medium text-[var(--text-link)] rounded-md hover:underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand)]"
            >
              {link.label}
              <ArrowRight className="w-3.5 h-3.5" aria-hidden />
            </Link>
          )}
        </div>
      </header>
      <div className="flex-1 min-w-0">{children}</div>
    </section>
  )
}

/** Compact inline empty line used inside cards. */
export function CardEmpty({ title, body }: { title: string; body?: string }) {
  return (
    <div className="rounded-[var(--radius-md)] border border-dashed border-[var(--border-default)] px-4 py-5 text-center">
      <p className="type-small font-medium text-[var(--text-secondary)]">{title}</p>
      {body && <p className="type-caption text-[var(--text-tertiary)] mt-1">{body}</p>}
    </div>
  )
}
