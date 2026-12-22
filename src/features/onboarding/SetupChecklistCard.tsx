import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { X } from 'lucide-react'
import useSetupChecklist from './useSetupChecklist'
import { ProgressRing } from '../../ui'

/**
 * The setup checklist card — shown in the sidebar (the home's admin block
 * shows the full list). Painted with theme tokens only, so it reads the same
 * on any surface, light or dark. Server state (server/setup/state.ts); gone once data collection has started.
 * Collapsed rail: a progress ring linking to the next open step.
 */
export default function SetupChecklistCard({
  collapsed = false,
  onDismiss,
}: {
  collapsed?: boolean
  onDismiss?: () => void
}) {
  const { t } = useTranslation()
  const { state, error, next, pct, isDone } = useSetupChecklist()
  if (error || isDone || !state) return null
  const to = `/setup?step=${next?.key ?? 'kickoff'}`
  const label = t('setup.card.title')

  if (collapsed) {
    return (
      <Link
        to={to}
        className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full hover:bg-[var(--bg-hover)]"
        aria-label={`${label} · ${t('setup.progress', { completed: state.completed, total: state.total })}`}
        title={label}
      >
        <ProgressRing value={pct} max={100} size={32} thickness={3} track="var(--border-subtle)" animate={false} />
      </Link>
    )
  }

  return (
    <div className="relative mx-3 mb-3 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] hover:bg-[var(--bg-hover)]">
      <Link to={to} className="block px-3 py-2.5 pr-8" data-testid="setup-sidebar">
        <span className="flex items-center justify-between gap-2 text-caption font-semibold text-[var(--text-primary)]">
          {label}
          <span className="tabular-nums text-[var(--text-tertiary)]">
            {state.completed}/{state.total}
          </span>
        </span>
        <span className="mt-1.5 block h-1 overflow-hidden rounded-full bg-[var(--border-subtle)]" aria-hidden>
          <span className="block h-full rounded-full bg-[var(--color-signal)]" style={{ width: `${pct}%` }} />
        </span>
        {next && (
          <span className="mt-1.5 block truncate text-caption text-[var(--text-tertiary)]">
            {t('setup.card.next', { step: t(`setup.steps.${next.key}.title`) })}
          </span>
        )}
      </Link>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="absolute right-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-tertiary)] hover:text-[var(--text-primary)]"
          aria-label={t('setup.card.hide')}
        >
          <X className="h-3.5 w-3.5" aria-hidden />
        </button>
      )}
    </div>
  )
}
