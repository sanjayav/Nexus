import { useTranslation } from 'react-i18next'
import { ArrowRight, CornerDownLeft } from 'lucide-react'
import { Button, ButtonLink, EmptyState } from '../../../ui'
import type { NextAction } from '../model'

const DOT: Record<NextAction['tone'], string> = {
  danger: 'var(--status-danger)',
  warning: 'var(--status-warning)',
  brand: 'var(--color-signal)',
  neutral: 'var(--text-quaternary)',
}

/**
 * "Next up" — the one thing to do now, with one primary action. When nothing
 * waits, a calm all-clear (never an empty box).
 */
export default function NextActionCard({ action, className = '' }: { action: NextAction | null; className?: string }) {
  const { t } = useTranslation()
  if (!action) {
    return (
      <section
        className={`surface-paper flex items-center ${className}`}
        data-home-block="next"
        data-next="clear"
        aria-label={t('home.next.aria')}
      >
        <EmptyState
          variant="cleared"
          density="compact"
          title={t('home.next.clearTitle')}
          body={t('home.next.clearBody')}
          className="w-full"
        />
      </section>
    )
  }

  const scrollTo = action.cta?.to.startsWith('#') ? action.cta.to.slice(1) : null
  return (
    <section
      className={`surface-paper relative flex flex-col p-6 sm:p-7 ${className}`}
      data-home-block="next"
      data-next={action.id}
      aria-labelledby="home-next-title"
    >
      <p className="flex items-center gap-2 text-caption font-medium text-[var(--text-tertiary)]">
        <span className="h-1.5 w-1.5 rounded-full" style={{ background: DOT[action.tone] }} aria-hidden />
        {action.eyebrow}
      </p>
      <h2 id="home-next-title" className="type-h2 mt-3 text-[var(--text-primary)] text-balance line-clamp-3">
        {action.title}
      </h2>
      {action.body && <p className="mt-2 type-body text-[var(--text-secondary)] max-w-[60ch]">{action.body}</p>}
      {action.quote && (
        <blockquote className="mt-4 flex gap-2.5 rounded-[var(--radius-lg)] bg-[var(--status-danger-soft)] px-3.5 py-2.5 text-small text-[var(--text-primary)]">
          <CornerDownLeft className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-[var(--status-danger)]" aria-hidden />
          <span className="break-words">{action.quote}</span>
        </blockquote>
      )}
      {action.preview && action.preview.length > 0 && (
        <ul
          className="mt-5 divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)]"
          aria-label={t('home.next.alsoWaiting')}
        >
          {action.preview.map((p) => (
            <li key={p.id} className="flex items-center gap-3 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="truncate text-small text-[var(--text-primary)]">{p.primary}</p>
                {p.secondary && <p className="truncate text-caption text-[var(--text-tertiary)]">{p.secondary}</p>}
              </div>
              {p.trail && (
                <span
                  className={`flex-shrink-0 whitespace-nowrap text-caption tabular-nums ${p.tone === 'danger' ? 'font-medium text-[var(--status-danger)]' : p.tone === 'warning' ? 'font-medium text-[var(--status-warning)]' : 'text-[var(--text-tertiary)]'}`}
                >
                  {p.trail}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="mt-auto flex flex-wrap items-center justify-between gap-x-4 gap-y-3 pt-6">
        {action.meta.length > 0 ? (
          <p className="flex min-w-0 flex-wrap gap-x-2 text-caption text-[var(--text-tertiary)]">
            {action.meta.map((m, i) => (
              <span key={i} className={i > 0 ? "before:mr-2 before:content-['·']" : ''}>
                {m}
              </span>
            ))}
          </p>
        ) : (
          <span />
        )}
        {action.cta &&
          (scrollTo ? (
            <Button
              size="lg"
              icon={<ArrowRight className="h-4 w-4" aria-hidden />}
              iconPosition="right"
              onClick={() => document.getElementById(scrollTo)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
            >
              {action.cta.label}
            </Button>
          ) : (
            <ButtonLink to={action.cta.to} variant="primary" size="lg">
              {action.cta.label}
              <ArrowRight className="h-4 w-4" aria-hidden />
            </ButtonLink>
          ))}
      </div>
    </section>
  )
}
