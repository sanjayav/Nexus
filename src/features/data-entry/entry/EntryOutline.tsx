import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Check, CornerUpLeft } from 'lucide-react'
import { itemLabel } from '../../../lib/itemLabel'
import type { QuestionAssignment } from '../api'
import { outlineProgress, outlineState, type OutlineState } from './model'

/**
 * The contributor's tasks as a sticky outline beside the entry form: one line
 * per assignment with a completion glyph, the open one marked. Moving to the
 * next figure is one click, so a filing reads as one continuous form.
 */
export default function EntryOutline({
  assignments,
  currentId,
}: {
  assignments: QuestionAssignment[]
  currentId: string | null
}) {
  const { t, i18n } = useTranslation()
  const { done, total } = outlineProgress(assignments)
  return (
    <nav aria-label={t('dataEntry.outline.aria')} className="text-small">
      <div className="mb-2 flex items-baseline justify-between gap-2 px-2">
        <span className="font-medium text-[var(--text-primary)]">{t('dataEntry.outline.title')}</span>
        <span className="text-caption tabular-nums text-[var(--text-tertiary)]">
          {t('dataEntry.outline.progress', { done, total })}
        </span>
      </div>
      <ol className="space-y-px">
        {assignments.map((a) => {
          const current = a.id === currentId
          const state = outlineState(a.status)
          return (
            <li key={a.id}>
              <Link
                to={`/data/entry/${a.questionId}?assignment=${a.id}`}
                aria-current={current ? 'page' : undefined}
                title={itemLabel(a, i18n.language)}
                className={`flex min-h-8 items-center gap-2 rounded-control px-2 py-1 transition-colors duration-micro ${
                  current
                    ? 'bg-[var(--nav-active-bg)] text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Glyph state={state} label={t(`dataEntry.outline.state.${state}`)} />
                <span className="min-w-11 flex-shrink-0 whitespace-nowrap font-mono text-caption text-[var(--text-tertiary)]">
                  {a.gri_code}
                </span>
                <span className={`min-w-0 flex-1 truncate ${current ? 'font-medium' : ''}`}>
                  {itemLabel(a, i18n.language)}
                </span>
              </Link>
            </li>
          )
        })}
      </ol>
    </nav>
  )
}

/** Completion glyph: empty ring → half ring → filled ring → check; a return arrow when sent back. */
function Glyph({ state, label }: { state: OutlineState; label: string }) {
  const box = 'flex h-3.5 w-3.5 flex-shrink-0 items-center justify-center'
  if (state === 'approved')
    return (
      <span className={box} role="img" aria-label={label}>
        <Check className="h-3.5 w-3.5 text-[var(--text-secondary)]" aria-hidden />
      </span>
    )
  if (state === 'returned')
    return (
      <span className={box} role="img" aria-label={label}>
        <CornerUpLeft className="h-3.5 w-3.5 text-[var(--status-danger)]" aria-hidden />
      </span>
    )
  return (
    <span className={box} role="img" aria-label={label}>
      <svg viewBox="0 0 14 14" className="h-3 w-3" aria-hidden>
        <circle cx="7" cy="7" r="5.5" fill="none" stroke="var(--text-quaternary)" strokeWidth="1.5" />
        {state === 'started' && <path d="M7 1.5 A5.5 5.5 0 0 1 7 12.5 Z" fill="var(--text-secondary)" />}
        {state === 'submitted' && <circle cx="7" cy="7" r="3.5" fill="var(--text-secondary)" />}
      </svg>
    </span>
  )
}
