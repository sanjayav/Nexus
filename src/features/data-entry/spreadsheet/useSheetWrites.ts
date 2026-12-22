import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { conflictCurrent, isEditConflict } from '../../../lib/api/assignments'
import { errorMessage } from '../../../lib/http/client'
import { asNumber } from '../../../lib/formulas'
import type { AssignmentPatch, AssignmentStatus, QuestionAssignment } from '../api'
import { usePatchAssignmentCache } from '../../../lib/queries'
import { useUpdateAssignment } from '../queries'
import { parseCellInput } from './model'
import type { FormulaEngineState } from './useFormulaEngine'

export type RowSave = { state: 'saving' } | { state: 'saved' } | { state: 'error'; message: string }

export type SheetSaveState = 'idle' | 'saving' | 'saved' | 'error'

/** How long a row shows its "saved" tick. */
const SAVED_FLASH_MS = 2000

export interface SheetWrites {
  saves: ReadonlyMap<string, RowSave>
  /** Parse what was typed into a value cell and save it (number, formula or clear). */
  commit: (a: QuestionAssignment, raw: string) => void
  /** Move a row to another status. */
  move: (a: QuestionAssignment, to: AssignmentStatus) => void
  /** Sheet-level indicator for the header. */
  state: SheetSaveState
  errorCount: number
  lastSavedAt: number | null
}

/**
 * Autosave for the grid: every committed cell is one versioned assignment
 * write (serialised per row by the client), the cache takes the server row,
 * and each row carries its own saving / saved / error state. A stale tab gets
 * the server's copy back (409 edit_conflict) and an explanation on the row.
 */
export function useSheetWrites(engine: FormulaEngineState): SheetWrites {
  const { t } = useTranslation()
  const update = useUpdateAssignment()
  const patchCache = usePatchAssignmentCache()
  const [saves, setSaves] = useState<Map<string, RowSave>>(() => new Map())
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null)
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>())

  useEffect(() => {
    const pending = timers.current
    return () => pending.forEach(clearTimeout)
  }, [])

  const mark = useCallback((id: string, next: RowSave | null) => {
    const timer = timers.current.get(id)
    if (timer) clearTimeout(timer)
    timers.current.delete(id)
    setSaves((prev) => {
      const m = new Map(prev)
      if (next) m.set(id, next)
      else m.delete(id)
      return m
    })
    if (next?.state === 'saved') {
      timers.current.set(
        id,
        setTimeout(() => {
          mark(id, null)
        }, SAVED_FLASH_MS),
      )
    }
  }, [])

  const { mutateAsync } = update
  const write = useCallback(
    async (a: QuestionAssignment, patch: AssignmentPatch) => {
      mark(a.id, { state: 'saving' })
      try {
        await mutateAsync({ id: a.id, patch })
        mark(a.id, { state: 'saved' })
        setLastSavedAt(Date.now())
      } catch (e) {
        const current = conflictCurrent(e)
        if (current) patchCache(current.id, current)
        mark(a.id, { state: 'error', message: isEditConflict(e) ? t('entry.save.conflict') : errorMessage(e) })
      }
    },
    [mark, mutateAsync, patchCache, t],
  )

  const commit = useCallback(
    (a: QuestionAssignment, raw: string) => {
      const input = parseCellInput(raw)
      const status: AssignmentStatus = a.status === 'not_started' ? 'in_progress' : a.status
      switch (input.kind) {
        case 'invalid':
          mark(a.id, { state: 'error', message: t('dataEntry.sheet.notANumber', { text: input.text }) })
          return
        case 'clear':
          void write(a, { value: null, formula: null, status })
          return
        case 'number':
          void write(a, { value: input.value, formula: null, status })
          return
        case 'formula': {
          // An error result (#REF!, #DIV/0!) keeps the value empty but saves
          // the formula so the user can fix it; without the engine the next
          // load computes it.
          const result = engine.evaluate(a.id, input.formula)
          void write(a, { value: result === null ? null : asNumber(result), formula: input.formula, status })
          return
        }
      }
    },
    [engine, mark, t, write],
  )

  const move = useCallback((a: QuestionAssignment, to: AssignmentStatus) => void write(a, { status: to }), [write])

  let saving = 0
  let errorCount = 0
  for (const s of saves.values()) {
    if (s.state === 'saving') saving += 1
    else if (s.state === 'error') errorCount += 1
  }
  const state: SheetSaveState = saving > 0 ? 'saving' : errorCount > 0 ? 'error' : lastSavedAt ? 'saved' : 'idle'

  return { saves, commit, move, state, errorCount, lastSavedAt }
}
