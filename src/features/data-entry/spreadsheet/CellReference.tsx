/**
 * Formula-aware value cell.
 *
 * Display mode: the computed value (fx mark when it is a formula). Click or
 * focus selects it as the formula-bar target; Enter, F2, double-click or
 * simply typing starts editing; ↑/↓ move to the row above/below.
 * Edit mode: Enter saves and moves down (Shift+Enter up), Tab saves and moves
 * on, Esc reverts. Formula errors (#REF!, #DIV/0!) show in the danger tone
 * with HyperFormula's message as the tooltip.
 */
import { useState, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { AlertCircle, Check, FunctionSquare, Loader2 } from 'lucide-react'
import { isFormula, type CellResult } from '../../../lib/formulas'
import type { RowSave } from './useSheetWrites'

interface CellError {
  error: string
  message: string
}

function isCellError(v: CellResult): v is CellError {
  return v !== null && typeof v === 'object'
}

export interface CellReferenceProps {
  /** Grid row index (keyboard navigation target). */
  row: number
  /** The text the user entered: a `=formula` or a number. */
  rawText: string
  /** The engine's result, for display. */
  computed: CellResult
  isActive: boolean
  editable: boolean
  save: RowSave | undefined
  /** Format a numeric result for display (locale grouping). */
  format: (n: number) => string
  onActivate: () => void
  onCommit: (raw: string) => void
  /** Move focus to the value cell `delta` rows away. */
  onMove: (delta: number) => void
  /** Accessible name, e.g. "Value for 305-1". */
  label: string
}

function displayOf(v: CellResult, format: (n: number) => string): string {
  if (v === null || v === '') return '—'
  if (typeof v === 'number') return format(v)
  if (typeof v === 'string') return v
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE'
  return v.error
}

const BASE =
  'h-9 w-full rounded-[var(--radius-sm)] px-2 text-small tabular-nums outline-none transition-[background-color,box-shadow] duration-micro ease-out'

export function CellReference({
  row,
  rawText,
  computed,
  isActive,
  editable,
  save,
  format,
  onActivate,
  onCommit,
  onMove,
  label,
}: CellReferenceProps) {
  const { t } = useTranslation()
  const [draft, setDraft] = useState<string | null>(null)

  const startEdit = (initial = rawText) => {
    if (editable) setDraft(initial)
  }
  const finish = (keep: boolean, move = 0) => {
    if (draft === null) return
    setDraft(null)
    if (keep && draft !== rawText) onCommit(draft)
    if (move !== 0)
      requestAnimationFrame(() => {
        onMove(move)
      })
  }

  if (draft !== null && editable) {
    return (
      <input
        autoFocus
        data-cell="value"
        data-row={row}
        spellCheck={false}
        autoComplete="off"
        value={draft}
        onChange={(e) => {
          setDraft(e.target.value)
        }}
        onBlur={() => {
          finish(true)
        }}
        onKeyDown={(e: KeyboardEvent<HTMLInputElement>) => {
          if (e.key === 'Escape') {
            e.preventDefault()
            finish(false)
          } else if (e.key === 'Enter') {
            e.preventDefault()
            finish(true, e.shiftKey ? -1 : 1)
          } else if (e.key === 'Tab') finish(true)
        }}
        aria-label={t('spreadsheet.editorFor', { cell: label })}
        className={`${BASE} border border-[var(--border-focus)] bg-[var(--bg-primary)] text-right font-mono shadow-[var(--shadow-focus)]`}
      />
    )
  }

  const cellError = isCellError(computed) ? computed : null
  const failed = save?.state === 'error'
  const empty = computed === null || computed === ''
  const display = displayOf(computed, format)
  const tip =
    save?.state === 'error' ? save.message : cellError ? cellError.message : isFormula(rawText) ? rawText : undefined

  return (
    <button
      type="button"
      data-cell="value"
      data-row={row}
      onClick={onActivate}
      onFocus={onActivate}
      onDoubleClick={() => {
        startEdit()
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === 'F2') {
          e.preventDefault()
          startEdit()
        } else if (e.key === 'ArrowDown') {
          e.preventDefault()
          onMove(1)
        } else if (e.key === 'ArrowUp') {
          e.preventDefault()
          onMove(-1)
        } else if (editable && e.key.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey) {
          e.preventDefault()
          startEdit(e.key)
        }
      }}
      title={tip}
      aria-label={`${label}: ${display}`}
      aria-invalid={failed || cellError !== null || undefined}
      aria-readonly={!editable || undefined}
      className={`${BASE} inline-flex items-center justify-end gap-2 text-right hover:bg-[var(--bg-hover)] focus-visible:bg-[var(--bg-hover)] ${
        isActive ? 'shadow-[inset_0_0_0_1.5px_var(--color-brand)]' : ''
      } ${cellError || failed ? 'text-[var(--status-danger)]' : empty ? 'text-[var(--text-quaternary)]' : 'text-[var(--text-primary)]'} ${editable ? 'cursor-cell' : 'cursor-default'}`}
    >
      <span className="inline-flex w-4 flex-shrink-0 justify-center" aria-hidden>
        {save?.state === 'saving' ? (
          <Loader2 className="h-3 w-3 animate-spin text-[var(--text-tertiary)]" />
        ) : save?.state === 'saved' ? (
          <Check className="h-3.5 w-3.5 text-[var(--status-success)]" />
        ) : failed ? (
          <AlertCircle className="h-3.5 w-3.5" />
        ) : isFormula(rawText) && !cellError ? (
          <FunctionSquare className="h-3 w-3 text-[var(--text-tertiary)]" />
        ) : null}
      </span>
      <span className="min-w-0 flex-1 truncate">{display}</span>
    </button>
  )
}
