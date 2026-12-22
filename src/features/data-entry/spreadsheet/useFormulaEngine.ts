import { useCallback, useEffect, useRef, useState } from 'react'
import {
  cellLabel,
  loadAssignmentsToEngine,
  VALUE_COL_INDEX,
  type CellResult,
  type FormulaEngine,
} from '../../../lib/formulas'
import type { QuestionAssignment } from '../api'
import { engineSignature, rawCellText, toEngineRows } from './model'

const SHEET = 'Disclosures'

export interface FormulaEngineState {
  /** False until HyperFormula has loaded (lazy chunk) and been seeded. */
  ready: boolean
  /** A1 label of a row's value cell ("D5"), or '' when the row is not visible. */
  labelOf: (assignmentId: string) => string
  /** The editor text and the displayed result of a row's value cell. */
  cellOf: (a: QuestionAssignment) => { raw: string; computed: CellResult }
  /** Put a formula into the engine and return its result (null when the engine is not ready). */
  evaluate: (assignmentId: string, formula: string) => CellResult | null
}

/**
 * HyperFormula behind the grid. Loaded on first use (src/lib/formulaEngine,
 * its own chunk) and rebuilt when the visible rows' identity, order, values
 * or formulas change, so engine row i is always grid row i and A1 references
 * mean what the user sees.
 */
export function useFormulaEngine(rows: readonly QuestionAssignment[]): FormulaEngineState {
  const engineRef = useRef<FormulaEngine | null>(null)
  const rowsRef = useRef(rows)
  const [ready, setReady] = useState(false)
  const [, setTick] = useState(0)
  const signature = engineSignature(rows)

  // Runs before the rebuild effect below in the same commit.
  useEffect(() => {
    rowsRef.current = rows
  })

  useEffect(() => {
    let cancelled = false
    void import('../../../lib/formulaEngine').then(
      ({ createEngine }) => {
        if (cancelled) return
        const fresh = createEngine()
        loadAssignmentsToEngine(fresh, toEngineRows(rowsRef.current), SHEET)
        engineRef.current?.destroy()
        engineRef.current = fresh
        setReady(true)
        setTick((n) => n + 1)
      },
      (err: unknown) => {
        // The grid still works without the engine: cells show stored values and
        // formulas are saved as text (computed on the next successful load).
        console.warn('[spreadsheet] formula engine failed to load', err)
      },
    )
    return () => {
      cancelled = true
      engineRef.current?.destroy()
      engineRef.current = null
      setReady(false)
    }
  }, [signature])

  const indexOf = useCallback((id: string) => rows.findIndex((a) => a.id === id), [rows])

  const labelOf = useCallback(
    (id: string) => {
      const i = indexOf(id)
      return i < 0 ? '' : cellLabel(VALUE_COL_INDEX, i)
    },
    [indexOf],
  )

  const cellOf = useCallback(
    (a: QuestionAssignment) => {
      const raw = rawCellText(a)
      const engine = engineRef.current
      const i = indexOf(a.id)
      if (!ready || !engine || i < 0) return { raw, computed: a.value ?? null }
      return { raw, computed: engine.getCellValue(SHEET, i, VALUE_COL_INDEX) }
    },
    [indexOf, ready],
  )

  const evaluate = useCallback(
    (id: string, formula: string) => {
      const engine = engineRef.current
      const i = indexOf(id)
      if (!engine || i < 0) return null
      engine.setCell(SHEET, i, VALUE_COL_INDEX, formula)
      setTick((n) => n + 1)
      return engine.getCellValue(SHEET, i, VALUE_COL_INDEX)
    },
    [indexOf],
  )

  return { ready, labelOf, cellOf, evaluate }
}
