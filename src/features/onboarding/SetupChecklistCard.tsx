import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { X } from 'lucide-react'
import useSetupChecklist from './useSetupChecklist'

/**
 * The setup checklist in the sidebar (the home's admin block shows the full
 * list). Server state (api/_setup.ts); gone once data collection has started.
 * Collapsed rail: a progress ring linking to the next open step.
 */
export default function SetupChecklistCard({ collapsed = false, onDismiss }: { collapsed?: boolean; onDismiss?: () => void }) {
  const { t } = useTranslation()
  const { state, error, next, pct, isDone } = useSetupChecklist()
  if (error || isDone || !state) return null
  const to = `/setup?step=${next?.key ?? 'kickoff'}`
  const label = t('setup.card.title')

  if (collapsed) {
    const r = 13
    const c = 2 * Math.PI * r
    return (
      <Link to={to} className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full hover:bg-[var(--sidebar-hover-bg)]" aria-label={`${label} · ${t('setup.progress', { completed: state.completed, total: state.total })}`} title={label}>
        <svg width="32" height="32" aria-hidden>
          <circle cx="16" cy="16" r={r} fill="none" stroke="var(--sidebar-divider)" strokeWidth="3" />
          <circle cx="16" cy="16" r={r} fill="none" stroke="var(--sidebar-accent)" strokeWidth="3" strokeLinecap="round" strokeDasharray={`${c} ${c}`} strokeDashoffset={c - (pct / 100) * c} transform="rotate(-90 16 16)" />
        </svg>
      </Link>
    )
  }

  return (
    <div className="relative mx-3 mb-3 rounded-[var(--radius-lg)] border border-[var(--sidebar-divider)] hover:bg-[var(--sidebar-hover-bg)]">
      <Link to={to} className="block px-3 py-2.5 pr-8" data-testid="setup-sidebar">
        <span className="flex items-center justify-between gap-2 text-caption font-semibold text-[var(--sidebar-fg)]">
          {label}<span className="tabular-nums text-[var(--sidebar-fg-muted)]">{state.completed}/{state.total}</span>
        </span>
        <span className="mt-1.5 block h-1 overflow-hidden rounded-full bg-[var(--sidebar-divider)]" aria-hidden>
          <span className="block h-full rounded-full bg-[var(--sidebar-accent)]" style={{ width: `${pct}%` }} />
        </span>
        {next && <span className="mt-1.5 block truncate text-caption text-[var(--sidebar-fg-muted)]">{t('setup.card.next', { step: t(`setup.steps.${next.key}.title`) })}</span>}
      </Link>
      {onDismiss && (
        <button type="button" onClick={onDismiss} className="absolute right-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-md text-[var(--sidebar-fg-subtle)] hover:text-[var(--sidebar-fg)]" aria-label={t('setup.card.hide')}>
          <X className="h-3.5 w-3.5" aria-hidden />
        </button>
      )}
    </div>
  )
}
