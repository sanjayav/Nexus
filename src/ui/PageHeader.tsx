import { ReactNode } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { Link } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { dur, ease, STAGGER } from './motion'

export interface Breadcrumb {
  label: string
  to?: string
}

interface PageHeaderProps {
  eyebrow?: string
  /** Uniform top-of-page breadcrumb trail (e.g. Work / Tasks / Overdue). */
  breadcrumbs?: Breadcrumb[]
  title: string
  /** Alias for subtitle — plain prose under the H1. */
  description?: ReactNode
  subtitle?: ReactNode
  actions?: ReactNode
  /** Small items after the title (status pill, framework badge). */
  meta?: ReactNode
  /** Optional strip above the title (e.g. the reporting-pipeline JourneyBar). */
  journey?: ReactNode
  /** Content below the title block (filters, underline Tabs). */
  children?: ReactNode
  /** 'default' — h1 (26/32). 'hero' — display (36/40) on the leaf contour wash. */
  variant?: 'default' | 'hero'
  /** Hairline under the header (pair with underline tabs in `children`). */
  divided?: boolean
}

/**
 * PageHeader — the anchor of every page and its ONLY entrance stagger
 * (PageTransition lifts the page 6 px). Breadcrumb, eyebrow, title,
 * description and actions arrive 30 ms apart.
 *
 * Anatomy: [breadcrumbs] · [eyebrow] · title + meta | actions · description
 * (max 65ch) · children (tabs / filters). 32 px below before content.
 */
export default function PageHeader({
  eyebrow,
  breadcrumbs,
  title,
  description,
  subtitle,
  actions,
  meta,
  journey,
  children,
  variant = 'default',
  divided = false,
}: PageHeaderProps) {
  const { t } = useTranslation()
  const reduce = useReducedMotion()
  const sub = description ?? subtitle
  const hero = variant === 'hero'

  let step = 0
  const enter = () => {
    const i = step++
    return reduce
      ? {}
      : {
          initial: { opacity: 0, y: 6 },
          animate: { opacity: 1, y: 0 },
          transition: { duration: dur.base, ease: ease.out, delay: 0.03 + i * STAGGER },
        }
  }

  return (
    <div
      className={[
        hero
          ? 'backdrop-mesh -mx-4 -mt-6 mb-8 px-4 pb-8 pt-8 sm:-mx-6 sm:px-6 lg:-mx-10 lg:-mt-8 lg:px-10 lg:pt-10 rounded-t-[var(--radius-panel)]'
          : 'mb-8',
        divided && !hero ? 'border-b border-[var(--border-subtle)]' : '',
      ].join(' ')}
    >
      {breadcrumbs && breadcrumbs.length > 0 && (
        <motion.nav
          aria-label={t('components.breadcrumb')}
          {...enter()}
          className="mb-3 flex flex-wrap items-center gap-1 text-small text-[var(--text-tertiary)]"
        >
          {breadcrumbs.map((b, i) => {
            const last = i === breadcrumbs.length - 1
            return (
              <span key={`${b.label}-${i}`} className="inline-flex items-center gap-1 whitespace-nowrap">
                {b.to && !last ? (
                  <Link to={b.to} className="rounded-[4px] transition-colors hover:text-[var(--text-primary)]">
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
        </motion.nav>
      )}
      {journey && (
        <motion.div {...enter()} className="mb-6">
          {journey}
        </motion.div>
      )}
      <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between sm:gap-6">
        <div className="min-w-0 flex-1">
          {eyebrow && (
            <motion.span {...enter()} className="kicker mb-2 block">
              {eyebrow}
            </motion.span>
          )}
          <motion.div {...enter()} className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <h1 className={`${hero ? 'type-display' : 'type-h1'} text-[var(--text-primary)] text-balance`}>{title}</h1>
            {meta && <div className="flex items-center gap-2">{meta}</div>}
          </motion.div>
          {sub && (
            <motion.p
              {...enter()}
              className={`max-w-[65ch] text-[var(--text-secondary)] text-pretty ${hero ? 'mt-3 text-lead' : 'mt-2 type-body'}`}
            >
              {sub}
            </motion.p>
          )}
        </div>
        {actions && (
          <motion.div
            {...enter()}
            className="flex flex-shrink-0 flex-wrap items-center gap-2 [&>*]:flex-1 sm:[&>*]:flex-initial"
          >
            {actions}
          </motion.div>
        )}
      </div>
      {children && <div className={divided ? 'mt-5' : 'mt-6'}>{children}</div>}
    </div>
  )
}
