import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CalendarClock, Check, Trash2 } from 'lucide-react'
import { BulkAction, BulkActionBar } from '../../../ui'

/**
 * Bulk actions for selected assignments: move every deadline (inline date
 * form on the ink bar) or remove them. The bar itself is ui/BulkActionBar.
 */
export default function AssignmentBulkActions({
  count,
  busy,
  onClear,
  onRemove,
  onSetDue,
}: {
  count: number
  busy: boolean
  onClear: () => void
  onRemove: () => void
  onSetDue: (due: string) => Promise<boolean>
}) {
  const { t } = useTranslation()
  const [dueOpen, setDueOpen] = useState(false)
  const [due, setDue] = useState('')

  useEffect(() => {
    if (count === 0) {
      setDueOpen(false)
      setDue('')
    }
  }, [count])

  return (
    <BulkActionBar
      count={count}
      countLabel={t('assignments.bulkBar.selected', { count })}
      clearLabel={t('assignments.bulkBar.clear')}
      aria-label={t('assignments.bulkBar.aria')}
      onClear={onClear}
    >
      {dueOpen ? (
        <form
          className="flex items-center gap-1"
          onSubmit={(e) => {
            e.preventDefault()
            if (!due) return
            void onSetDue(due).then((ok) => {
              if (ok) setDueOpen(false)
            })
          }}
        >
          <input
            type="date"
            value={due}
            onChange={(e) => setDue(e.target.value)}
            aria-label={t('assignments.bulkBar.dueDate')}
            autoFocus
            className="h-8 rounded-[var(--radius-md)] border border-[var(--sidebar-divider)] bg-transparent px-2 text-small text-[var(--sidebar-fg)] [color-scheme:dark]"
          />
          <BulkAction type="submit" tone="accent" disabled={!due} busy={busy} icon={<Check />}>
            {t('assignments.bulkBar.apply')}
          </BulkAction>
        </form>
      ) : (
        <BulkAction onClick={() => setDueOpen(true)} icon={<CalendarClock />}>
          {t('assignments.bulkBar.setDue')}
        </BulkAction>
      )}
      <BulkAction tone="danger" onClick={onRemove} disabled={busy} icon={<Trash2 />}>
        {t('assignments.bulkBar.remove')}
      </BulkAction>
    </BulkActionBar>
  )
}
