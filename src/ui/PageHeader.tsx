import { ReactNode } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { Link } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { dur, ease } from './motion'

export interface Breadcrumb {
  label: string
  to?: string
}

interface PageHeaderProps {
  /**
   * Plain context line above the title (a date, the reporting period). Rendered
   * in sentence case, never as an uppercase kicker. A node is allowed for a
   * mono indicator code beside the text.
   */
  eyebrow?: ReactNode
  /** Uniform top-of-page breadcrumb trail (e.g. Work / Tasks / Overdue). */
  breadcrumbs?: Breadcrumb[]
  title: string
  /** Alias for subtitle — plain prose under the H1. */
  description?: ReactNode
  subtitle?: ReactNode
  actions?: ReactNode
  /** Small items after the title (status, framework badge). */
  meta?: ReactNode
  /**
   * Optional quiet row under the title: facts about the page separated by
   * middots (period · framework · owner · last updated). Strings, or nodes.
   */
  metaRow?: ReactNode[]
  /** Optional strip above the title (e.g. the reporting-pipeline JourneyBar). */
  journey?: ReactNode
  /** Content below the title block (filters, underline Tabs). */
  children?: ReactNode
  /** 'default' — h1 (28/34). 'hero' — the same title with a 16 px lead paragraph. */
  variant?: 'default' | 'hero'
  /** Hairline under the header (pair with underline tabs in `children`). */
  divided?: boolean
}

/**
 * PageHeader — the anchor of every page. The title is set in the display
 * face (serif in Latin locales, sans under zh) on the plain page surface: no
 * wash, no contour motif, no uppercase kicker. The block fades in once
 * (180 ms, 4 px); nothing staggers.
 *
 * Anatomy: [breadcrumbs] · [eyebrow] · title + meta | actions · [metaRow] ·
 * description (max 65ch) · children (tabs / filters). 32 px below before content.
 */
export default function PageHeader({
  eyebrow,
  breadcrumbs,
  title,
  description,
  subtitle,
  actions,
  meta,
  metaRow,
  journey,
  children,
  variant = 'default',
  divided = false,
}: PageHeaderProps) {
  const { t } = useTranslation()
  const reduce = useReducedMotion()
  const sub = description ?? subtitle
  const hero = variant === 'hero'
  const facts = (metaRow ?? []).filter((f) => f !== null && f !== undefined && f !== false && f !== '')

  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: dur.fast, ease: ease.out }}
      className={['mb-8', divided ? 'border-b border-[var(--border-default)]' : ''].join(' ')}
    >
      {breadcrumbs && breadcrumbs.length > 0 && (
        <nav
          aria-label={t('components.breadcrumb')}
          className="mb-3 flex flex-wrap items-center gap-1 text-small text-[var(--text-tertiary)]"
        >
          {breadcrumbs.map((b, i) => {
            const last = i === breadcrumbs.length - 1
            return (
              <span key={`${b.label}-${i}`} className="inline-flex items-center gap-1 whitespace-nowrap">
                {b.to && !last ? (
                  <Link
                    to={b.to}
                    className="rounded-[var(--radius-xs)] transition-colors hover:text-[var(--text-primary)]"
                  >
                    {b.label}
                  </Link>
                ) : (
                  <span className={last ? 'text-[var(--text-secondary)]' : ''} aria-current={last ? 'page' : undefined}>
                    {b.label}
                  </span>
                )}
                {!last && <ChevronRight className="h-3.5 w-3.5 text-[var(--text-quaternary)]" aria-hidden />}
              </span>
            )
          })}
        </nav>
      )}
      {journey && <div className="mb-6">{journey}</div>}
      <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between sm:gap-6">
        <div className="min-w-0 flex-1">
          {eyebrow && <span className="mb-1.5 block text-small text-[var(--text-tertiary)]">{eyebrow}</span>}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <h1 className="type-h1 text-[var(--text-primary)] text-balance">{title}</h1>
            {meta && <div className="flex items-center gap-2">{meta}</div>}
          </div>
          {facts.length > 0 && (
            <ul
              data-page-meta
              className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-small text-[var(--text-tertiary)]"
            >
              {facts.map((fact, i) => (
                <li key={i} className="inline-flex items-center gap-2 whitespace-nowrap">
                  {i > 0 && (
                    <span aria-hidden className="text-[var(--text-quaternary)]">
                      ·
                    </span>
                  )}
                  {fact}
                </li>
              ))}
            </ul>
          )}
          {sub && (
            <p
              className={`max-w-[65ch] text-[var(--text-secondary)] text-pretty ${hero ? 'mt-3 text-lead' : 'mt-2 type-body'}`}
            >
              {sub}
            </p>
          )}
        </div>
        {actions && (
          <div className="flex flex-shrink-0 flex-wrap items-center gap-2 [&>*]:flex-1 sm:[&>*]:flex-initial">
            {actions}
          </div>
        )}
      </div>
      {children && <div className={divided ? 'mt-5' : 'mt-6'}>{children}</div>}
    </motion.div>
  )
}
