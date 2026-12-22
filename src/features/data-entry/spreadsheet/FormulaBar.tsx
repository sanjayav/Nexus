/**
 * Excel-style formula bar above the grid: [ D5 ] fx [ =SUM(D2:D4) ] [?]
 *
 * Edits the active cell's formula or number; Enter saves, Esc reverts,
 * Tab saves and moves focus on. Read-only until a cell is selected.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { FunctionSquare, HelpCircle } from 'lucide-react'
import { IconButton, Tooltip } from '../../../ui'

export interface FormulaBarProps {
  /** A1 label of the active cell; empty when nothing is selected. */
  activeCellLabel: string
  /** Formula text (starts with `=`) or the raw number of the active cell. */
  activeFormula: string
  disabled: boolean
  onCommit: (raw: string) => void
  onCancel: () => void
  onShowHelp: () => void
}

export function FormulaBar({
  activeCellLabel,
  activeFormula,
  disabled,
  onCommit,
  onCancel,
  onShowHelp,
}: FormulaBarProps) {
  const { t } = useTranslation()
  // null = showing the active cell; a string = the user's unsaved edit.
  const [draft, setDraft] = useState<string | null>(null)
  const value = draft ?? activeFormula

  const commit = () => {
    if (draft === null) return
    onCommit(draft)
    setDraft(null)
  }

  return (
    <div
      className="flex items-center gap-1 border-b border-[var(--border-subtle)] px-2 py-1.5"
      data-testid="formula-bar"
    >
      <span
        className="inline-flex h-8 min-w-[52px] items-center justify-center rounded-[var(--radius-sm)] bg-[var(--bg-secondary)] px-2 font-mono text-caption font-medium tabular-nums text-[var(--text-secondary)]"
        aria-label={t('spreadsheet.activeCell')}
      >
        {activeCellLabel || '—'}
      </span>
      <FunctionSquare className="mx-1.5 h-4 w-4 flex-shrink-0 text-[var(--text-tertiary)]" aria-hidden />
      <input
        type="text"
        spellCheck={false}
        autoCorrect="off"
        autoCapitalize="off"
        disabled={disabled}
        value={value}
        placeholder={disabled ? t('spreadsheet.selectCell') : t('spreadsheet.typeValue')}
        onChange={(e) => {
          setDraft(e.target.value)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            commit()
          } else if (e.key === 'Escape') {
            e.preventDefault()
            setDraft(null)
            onCancel()
          } else if (e.key === 'Tab') commit()
        }}
        onBlur={commit}
        className="h-8 min-w-0 flex-1 rounded-[var(--radius-sm)] bg-transparent px-2 font-mono text-small tabular-nums text-[var(--text-primary)] outline-none placeholder:font-sans placeholder:text-[var(--text-quaternary)] focus:bg-[var(--bg-secondary)] disabled:cursor-not-allowed"
        aria-label={t('spreadsheet.editor')}
      />
      <Tooltip content={t('spreadsheet.examples')}>
        <IconButton label={t('spreadsheet.help')} icon={<HelpCircle aria-hidden />} onClick={onShowHelp} />
      </Tooltip>
    </div>
  )
}
