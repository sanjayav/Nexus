import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Calendar, LayoutGrid, List, X } from 'lucide-react'
import SavedViewsBar from '../../../components/SavedViewsBar'
import { useFmt } from '../../../lib/fmt'
import { Kbd, SegmentedControl } from '../../../ui'
import type { FilterState, ViewMode } from './shared'

interface TaskToolbarProps {
  view: ViewMode
  onView: (v: ViewMode) => void
  filter: FilterState
  onFilter: (f: FilterState) => void
  dayFilter: string | null
  onClearDay: () => void
}

/**
 * List / board / calendar switch (keys 1–3, hinted with Kbd on wide
 * screens), the active one-day filter as a removable chip, and saved views.
 */
export default function TaskToolbar({ view, onView, filter, onFilter, dayFilter, onClearDay }: TaskToolbarProps) {
  const { t } = useTranslation()
  const f = useFmt()
  const opt = (value: ViewMode, label: string, icon: ReactNode, key: string) => ({
    value,
    icon,
    label: (
      <span className="inline-flex items-center gap-1.5">
        {label}
        <Kbd className="hidden sm:inline-flex">{key}</Kbd>
      </span>
    ),
  })

  return (
    <div className="flex items-center gap-3 flex-wrap">
      <SegmentedControl<ViewMode>
        aria-label={t('tasks.view.switchAria')}
        value={view}
        onChange={onView}
        options={[
          opt('list', t('tasks.view.list'), <List aria-hidden />, '1'),
          opt('board', t('tasks.view.board'), <LayoutGrid aria-hidden />, '2'),
          opt('calendar', t('tasks.view.calendar'), <Calendar aria-hidden />, '3'),
        ]}
      />
      {dayFilter && (
        <span className="inline-flex items-center gap-1 h-8 pl-3 pr-1 rounded-full border border-[var(--color-brand-line)] bg-[var(--color-brand-soft)] text-small text-[var(--text-primary)] whitespace-nowrap">
          {t('tasks.page.dueOn', { date: f.date(dayFilter, { style: 'medium' }) })}
          <button
            type="button"
            onClick={onClearDay}
            aria-label={t('tasks.page.clearDay')}
            className="w-6 h-6 inline-flex items-center justify-center rounded-full text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
          >
            <X className="w-3.5 h-3.5" aria-hidden />
          </button>
        </span>
      )}
      <SavedViewsBar<Partial<{ filter: FilterState; view: ViewMode }>>
        page="my-tasks"
        filters={{ filter, view }}
        onApply={(saved) => {
          if (saved.filter) onFilter(saved.filter)
          if (saved.view) onView(saved.view)
        }}
        className="basis-full sm:basis-auto sm:flex-1 min-w-0"
      />
    </div>
  )
}
