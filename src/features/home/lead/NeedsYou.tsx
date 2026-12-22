import { useTranslation } from 'react-i18next'
import { AlertCircle, ArrowRight, Check, Circle, CircleDot, Clock } from 'lucide-react'
import { Button, ButtonLink } from '../../../ui'
import type { NextAction } from '../model'

/** One status glyph per row: what kind of attention the item needs. */
function Glyph({ tone }: { tone: NextAction['tone'] | 'done' | 'quiet' }) {
  const cls = 'mt-[3px] h-4 w-4 flex-shrink-0'
  if (tone === 'danger') return <AlertCircle className={`${cls} text-[var(--status-danger)]`} aria-hidden />
  if (tone === 'warning') return <Clock className={`${cls} text-[var(--status-warning)]`} aria-hidden />
  if (tone === 'done') return <Check className={`${cls} text-[var(--status-success)]`} aria-hidden />
  if (tone === 'quiet') return <Circle className={`${cls} text-[var(--text-quaternary)]`} aria-hidden />
  return <CircleDot className={`${cls} text-[var(--text-primary)]`} aria-hidden />
}

/**
 * "Needs you" — the one thing to do now (from the rule-based next action,
 * home/model.ts) as the first row with its one primary action, then up to
 * three more things of the same kind as dense rows: status glyph, title,
 * owner or context, waiting time. When nothing waits, one calm line.
 */
export default function NeedsYou({ action, className = '' }: { action: NextAction | null; className?: string }) {
  const { t } = useTranslation()
  if (!action) {
    return (
      <section
        className={className}
        data-home-block="next"
        data-next="clear"
        aria-labelledby="home-next-title"
        role="status"
      >
        <h2 id="home-next-title" className="type-h2 text-[var(--text-primary)]">
          {t('home.next.heading')}
        </h2>
        <div className="mt-3 flex items-start gap-3 border-y border-[var(--border-default)] py-3">
          <Glyph tone="done" />
          <div className="min-w-0">
            <p className="text-body font-medium text-[var(--text-primary)]">{t('home.next.clearTitle')}</p>
            <p className="mt-0.5 text-small text-[var(--text-secondary)]">{t('home.next.clearBody')}</p>
          </div>
        </div>
      </section>
    )
  }

  const scrollTo = action.cta?.to.startsWith('#') ? action.cta.to.slice(1) : null
  const statusColour =
    action.tone === 'danger'
      ? 'text-[var(--status-danger)]'
      : action.tone === 'warning'
        ? 'text-[var(--status-warning)]'
        : 'text-[var(--text-tertiary)]'
  return (
    <section className={className} data-home-block="next" data-next={action.id} aria-labelledby="home-next-title">
      <h2 id="home-next-title" className="type-h2 text-[var(--text-primary)]">
        {t('home.next.heading')}
      </h2>
      <div className="mt-3 border-y border-[var(--border-default)]">
        <div className="flex flex-col gap-3 py-3 sm:flex-row sm:items-start">
          <div className="flex min-w-0 flex-1 items-start gap-3">
            <Glyph tone={action.tone} />
            <div className="min-w-0 flex-1">
              <p className="text-body font-medium text-[var(--text-primary)] text-balance">{action.title}</p>
              {action.body && (
                <p className="mt-0.5 max-w-[68ch] text-small text-[var(--text-secondary)]">{action.body}</p>
              )}
              {action.quote && (
                <blockquote className="mt-2 break-words border-l-2 border-[var(--status-danger)] pl-2.5 text-small text-[var(--text-secondary)]">
                  {action.quote}
                </blockquote>
              )}
              <p className="mt-1.5 flex flex-wrap gap-x-2 text-caption text-[var(--text-tertiary)]">
                <span className={statusColour}>{action.eyebrow}</span>
                {action.meta.map((m, i) => (
                  <span key={i} className="before:mr-2 before:content-['·']">
                    {m}
                  </span>
                ))}
              </p>
            </div>
          </div>
          {action.cta && (
            <div className="flex-shrink-0 pl-7 sm:pl-0">
              {scrollTo ? (
                <Button
                  icon={<ArrowRight className="h-4 w-4" aria-hidden />}
                  iconPosition="right"
                  onClick={() =>
                    document.getElementById(scrollTo)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                  }
                >
                  {action.cta.label}
                </Button>
              ) : (
                <ButtonLink to={action.cta.to} variant="primary">
                  {action.cta.label}
                  <ArrowRight className="h-4 w-4" aria-hidden />
                </ButtonLink>
              )}
            </div>
          )}
        </div>
        {action.preview && action.preview.length > 0 && (
          <ul className="border-t border-[var(--border-subtle)]" aria-label={t('home.next.alsoWaiting')}>
            {action.preview.map((p) => (
              <li
                key={p.id}
                className="flex min-h-[var(--row-h)] items-center gap-3 border-b border-[var(--border-subtle)] py-1.5 last:border-b-0"
              >
                <span className="-mt-[3px] inline-flex">
                  <Glyph tone={p.tone ?? 'quiet'} />
                </span>
                <span className="min-w-0 flex-1 truncate text-small text-[var(--text-primary)]">{p.primary}</span>
                {p.secondary && (
                  <span className="hidden min-w-0 max-w-[40%] flex-shrink truncate text-caption text-[var(--text-tertiary)] sm:block">
                    {p.secondary}
                  </span>
                )}
                {p.trail && (
                  <span
                    className={`w-28 flex-shrink-0 whitespace-nowrap text-right text-caption tabular-nums ${p.tone === 'danger' ? 'text-[var(--status-danger)]' : p.tone === 'warning' ? 'text-[var(--status-warning)]' : 'text-[var(--text-tertiary)]'}`}
                  >
                    {p.trail}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}
