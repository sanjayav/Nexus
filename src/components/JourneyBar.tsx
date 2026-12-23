import { Link, useNavigate } from 'react-router-dom'
import { Check, ChevronDown } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { periodDisplayLabel } from '../lib/periodLabel'
import type { Spine, SpineStage, SpineStageKey } from '../lib/journey'
import Menu from '../ui/Menu'

/**
 * JourneyBar — the cycle spine: Plan → Collect → Review → Write → Sign →
 * Publish for the open reporting period. One instance lives in the shell's
 * top bar, on every page; pages do not render their own.
 *
 * Presentational: the model (`lib/journey.cycleSpine`) says which stages are
 * done, which one the cycle is in and which one holds the user's next step
 * ("your turn", the soft pill). `hrefFor` returns where a stage opens for
 * this session, or null when the user has no page for it (then it is text).
 *
 *   wide     all six stages in a row
 *   compact  the current stage as one button; the six open in a menu
 */
export default function JourneyBar({
  spine,
  hrefFor,
  compact = false,
}: {
  spine: Spine
  hrefFor: (stage: SpineStageKey) => string | null
  compact?: boolean
}) {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const label = spine.period
    ? t('shell.spine.labelPeriod', { period: periodDisplayLabel(spine.period.label, i18n.language) })
    : t('shell.spine.label')

  const status = (s: SpineStage): string => {
    if (s.state === 'done') return t('shell.spine.state.done')
    if (s.state === 'upcoming') return t('shell.spine.state.upcoming')
    if (s.done != null && s.total != null && s.total > 0) {
      const counted = s.key === 'collect' || s.key === 'review'
      return t(counted && spine.scope === 'mine' ? 'shell.spine.progressMine' : 'shell.spine.progress', {
        done: s.done,
        total: s.total,
      })
    }
    return t('shell.spine.state.current')
  }

  if (compact) {
    const current = spine.stages.find((s) => s.state === 'current') ?? null
    const position = current ? spine.stages.indexOf(current) + 1 : spine.stages.length
    const stageName = t(current ? `shell.spine.stages.${current.key}` : 'shell.spine.published')
    return (
      <Menu
        width={264}
        align="start"
        aria-label={label}
        items={spine.stages.map((s) => {
          const href = hrefFor(s.key)
          return {
            id: s.key,
            icon: <Marker state={s.state} />,
            label: t(`shell.spine.stages.${s.key}`),
            hint: status(s),
            trailing: s.yours ? <YourTurn /> : undefined,
            disabled: !href,
            onSelect: href ? () => navigate(href) : undefined,
          }
        })}
        trigger={(props) => (
          <button
            type="button"
            {...props}
            data-spine="compact"
            aria-label={`${label} · ${stageName} ${position}/${spine.stages.length}`}
            className="inline-flex h-8 flex-shrink-0 items-center gap-1.5 rounded-[var(--radius-md)] px-2 text-small text-[var(--text-secondary)] transition-colors duration-[120ms] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] aria-expanded:bg-[var(--bg-hover)]"
          >
            <Marker state={current ? 'current' : 'done'} />
            <span className="font-medium text-[var(--text-primary)]">{stageName}</span>
            <span className="tabular-nums text-[var(--text-tertiary)]">
              {position}/{spine.stages.length}
            </span>
            <ChevronDown aria-hidden className="h-3 w-3 text-[var(--text-tertiary)]" />
          </button>
        )}
      />
    )
  }

  return (
    <nav aria-label={label} data-spine="wide" className="min-w-0">
      <ol className="flex items-center">
        {spine.stages.map((s, i) => {
          const href = hrefFor(s.key)
          const name = t(`shell.spine.stages.${s.key}`)
          const tone =
            s.state === 'current'
              ? 'font-medium text-[var(--text-primary)]'
              : s.state === 'done'
                ? 'text-[var(--text-secondary)]'
                : 'text-[var(--text-tertiary)]'
          const cls = `inline-flex h-7 items-center gap-1.5 whitespace-nowrap rounded-[var(--radius-md)] px-2 text-caption transition-colors duration-[120ms] ${tone} ${
            s.yours ? 'bg-[var(--nav-active-bg)]' : ''
          }`
          const body = (
            <>
              <Marker state={s.state} />
              <span>{name}</span>
              <span className="sr-only">
                {status(s)}
                {s.yours ? ` · ${t('shell.spine.yourTurn')}` : ''}
              </span>
            </>
          )
          const title = `${name} · ${status(s)}${s.yours ? ` · ${t('shell.spine.yourTurn')}` : ''}`
          return (
            <li key={s.key} className="flex items-center" data-stage={s.key} data-state={s.state}>
              {i > 0 && <span aria-hidden className="mx-0.5 h-px w-2.5 bg-[var(--border-strong)]" />}
              {href ? (
                <Link
                  to={href}
                  title={title}
                  aria-current={s.state === 'current' ? 'step' : undefined}
                  className={`${cls} hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]`}
                >
                  {body}
                </Link>
              ) : (
                <span title={title} aria-current={s.state === 'current' ? 'step' : undefined} className={cls}>
                  {body}
                </span>
              )}
            </li>
          )
        })}
      </ol>
    </nav>
  )
}

function Marker({ state }: { state: SpineStage['state'] }) {
  if (state === 'done') return <Check aria-hidden className="h-3 w-3 flex-shrink-0 text-[var(--text-tertiary)]" />
  return (
    <span
      aria-hidden
      className={`inline-block h-1.5 w-1.5 flex-shrink-0 rounded-full ${
        state === 'current' ? 'bg-[var(--text-primary)]' : 'border border-[var(--border-strong)]'
      }`}
    />
  )
}

function YourTurn() {
  const { t } = useTranslation()
  return <span className="text-caption text-[var(--text-secondary)]">{t('shell.spine.yourTurn')}</span>
}
