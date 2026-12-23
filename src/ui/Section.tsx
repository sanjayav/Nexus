import type { ReactNode } from 'react'

export interface SectionProps {
  title?: ReactNode
  description?: ReactNode
  /** Micro label above the title (uppercase in Latin; plain under zh). Use sparingly. */
  eyebrow?: string
  actions?: ReactNode
  children: ReactNode
  /** Hairline above the section (use between stacked sections). */
  divided?: boolean
  /** Settings layout: title column left (1/3), content right (2/3) from lg. */
  aside?: boolean
  id?: string
  className?: string
}

/**
 * Section — a page region WITHOUT card chrome. Title 20/28, one quiet line,
 * actions right, then content. Sections stack 32 px apart (`space-y-section`
 * on the parent); `divided` adds the single hairline between them. Use
 * `aside` for settings pages (label column on the left, fields on the right).
 */
export default function Section({
  title,
  description,
  eyebrow,
  actions,
  children,
  divided = false,
  aside = false,
  id,
  className = '',
}: SectionProps) {
  const head = (title || description || actions || eyebrow) && (
    <div className={aside ? 'lg:pr-8' : 'mb-4 flex items-end justify-between gap-4'} data-section-head>
      <div className="min-w-0">
        {eyebrow && <span className="kicker mb-1.5 block">{eyebrow}</span>}
        {title && <h2 className="type-h2 text-[var(--text-primary)]">{title}</h2>}
        {description && <p className="mt-1 max-w-2xl text-small text-[var(--text-secondary)]">{description}</p>}
      </div>
      {actions && <div className={`flex flex-shrink-0 items-center gap-2 ${aside ? 'mt-3' : ''}`}>{actions}</div>}
    </div>
  )
  return (
    <section
      id={id}
      className={`${divided ? 'border-t border-[var(--border-default)] pt-section' : ''} ${aside ? 'grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]' : ''} ${className}`}
    >
      {head}
      <div className="min-w-0">{children}</div>
    </section>
  )
}
