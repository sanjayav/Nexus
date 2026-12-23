import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ArrowUpRight } from 'lucide-react'
import type { AiCitation } from '../../lib/api/ai'
import { Tooltip } from '../../ui'
import { citationFigure } from './citations'

/** In-app paths only: a source link never leaves the application. */
const inApp = (href: string | null): href is string => !!href && href.startsWith('/') && !href.startsWith('//')

const CHIP =
  'mx-0.5 inline-flex h-4 min-w-4 -translate-y-px select-none items-center justify-center rounded-full px-1 align-baseline ' +
  'text-micro font-medium tabular-nums leading-none text-[var(--color-accent)] bg-[var(--color-accent-tint)] ' +
  'border border-[var(--color-accent-line)] transition-colors duration-micro'

/**
 * SourceChip — the numbered marker after a cited figure or statement. It
 * opens the cited record (value, disclosure, evidence…) through its `href`;
 * a source without a page is a plain marker with the same tooltip.
 */
export function SourceChip({ n, citation, onOpen }: { n: number; citation: AiCitation; onOpen?: () => void }) {
  const { t } = useTranslation()
  const figure = citationFigure(citation)
  const name = t('assistant.sources.chip', { n, label: citation.label })
  const tip = (
    <span className="block max-w-[260px] text-left">
      <span className="block">{citation.label}</span>
      {figure && <span className="block tabular-nums opacity-80">{figure}</span>}
    </span>
  )
  return (
    <Tooltip content={tip}>
      {inApp(citation.href) ? (
        <Link
          to={citation.href}
          onClick={onOpen}
          aria-label={name}
          data-source-chip={n}
          className={`${CHIP} hover:border-[var(--color-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]`}
        >
          {n}
        </Link>
      ) : (
        <span role="img" aria-label={name} data-source-chip={n} tabIndex={0} className={CHIP}>
          {n}
        </span>
      )}
    </Tooltip>
  )
}

/**
 * SourceList — the numbered sources under a piece of AI text: what each
 * number stands for, the stored figure, and a link to the record.
 */
export function SourceList({
  sources,
  onOpen,
  className = '',
}: {
  sources: ReadonlyArray<{ n: number; citation: AiCitation }>
  onOpen?: () => void
  className?: string
}) {
  const { t } = useTranslation()
  if (sources.length === 0) return null
  return (
    <section aria-label={t('assistant.sources.title')} className={className}>
      <h4 className="text-caption text-[var(--text-tertiary)]">
        {t('assistant.sources.count', { count: sources.length })}
      </h4>
      <ol className="mt-1 divide-y divide-[var(--border-subtle)] border-y border-[var(--border-subtle)]">
        {sources.map(({ n, citation }) => {
          const figure = citationFigure(citation)
          const body = (
            <>
              <span className="w-4 flex-shrink-0 text-right tabular-nums text-[var(--text-tertiary)]">{n}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[var(--text-primary)]">{citation.label}</span>
                <span className="block truncate text-[var(--text-tertiary)]">
                  {[t(`assistant.sources.kind.${citation.kind}`), figure].filter(Boolean).join(' · ')}
                </span>
              </span>
            </>
          )
          return (
            <li key={citation.key} className="text-caption">
              {inApp(citation.href) ? (
                <Link
                  to={citation.href}
                  onClick={onOpen}
                  className="group flex items-start gap-2 py-1.5 transition-colors duration-micro hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--border-focus)]"
                >
                  {body}
                  <ArrowUpRight
                    className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-[var(--text-quaternary)] group-hover:text-[var(--text-secondary)]"
                    aria-hidden
                  />
                </Link>
              ) : (
                <div className="flex items-start gap-2 py-1.5">{body}</div>
              )}
            </li>
          )
        })}
      </ol>
    </section>
  )
}
