import { useTranslation } from 'react-i18next'
import { Dialog, Kbd } from '../../../ui'

interface KeyboardShortcutsProps {
  open: boolean
  onClose: () => void
}

/** `label` is an i18n key; `keys` are shown as-is (key caps are language-neutral). */
const SHORTCUTS: { keys: string[]; label: string }[] = [
  { keys: ['J'], label: 'tasks.shortcuts.next' },
  { keys: ['K'], label: 'tasks.shortcuts.prev' },
  { keys: ['Enter'], label: 'tasks.shortcuts.open' },
  { keys: ['1'], label: 'tasks.shortcuts.list' },
  { keys: ['2'], label: 'tasks.shortcuts.board' },
  { keys: ['3'], label: 'tasks.shortcuts.calendar' },
  { keys: ['?'], label: 'tasks.shortcuts.overlay' },
  { keys: ['Esc'], label: 'tasks.shortcuts.close' },
]

/** The My Tasks shortcut sheet (opened with `?` or the header button). */
export default function KeyboardShortcuts({ open, onClose }: KeyboardShortcutsProps) {
  const { t } = useTranslation()
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('tasks.shortcuts.title')}
      description={t('tasks.shortcuts.description')}
      size="sm"
    >
      <ul className="divide-y divide-[var(--border-subtle)] -my-1">
        {SHORTCUTS.map((s) => (
          <li key={s.label} className="flex items-center justify-between gap-3 py-2">
            <span className="type-small text-[var(--text-secondary)]">{t(s.label)}</span>
            <span className="flex items-center gap-1">
              {s.keys.map((k) => (
                <Kbd key={k}>{k}</Kbd>
              ))}
            </span>
          </li>
        ))}
      </ul>
    </Dialog>
  )
}
