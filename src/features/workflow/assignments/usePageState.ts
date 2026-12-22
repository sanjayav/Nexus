import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import type { QuestionAssignment } from '../../../lib/api/assignments'

/**
 * Row selection for bulk actions. Selections that a filter hides are dropped,
 * so a bulk action never touches rows the user cannot see.
 */
export function useSelection(visible: QuestionAssignment[]) {
  const [selected, setSelected] = useState<Set<string>>(() => new Set())

  useEffect(() => {
    setSelected((prev) => {
      if (prev.size === 0) return prev
      const ids = new Set(visible.map((a) => a.id))
      const next = new Set([...prev].filter((id) => ids.has(id)))
      return next.size === prev.size ? prev : next
    })
  }, [visible])

  const toggle = useCallback((ids: string[], on: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev)
      for (const id of ids) {
        if (on) next.add(id)
        else next.delete(id)
      }
      return next
    })
  }, [])
  const clear = useCallback(() => setSelected(new Set()), [])

  return { selected, toggle, clear }
}

export type Sheet =
  { kind: 'none' } | { kind: 'new' } | { kind: 'bulk' } | { kind: 'edit'; id: string } | { kind: 'chase'; id: string }

/**
 * Which sheet or dialog is open. Deep links open one once, then the param is
 * cleared so a reload doesn't re-trigger it:
 *   ?action=bulk-assign  top bar "New" menu
 *   ?bulk=1 · ?new=1     command palette
 * `?new=1` waits for `ready` so the sheet can preselect an entity.
 */
export function useSheets(ready: boolean) {
  const [sheet, setSheet] = useState<Sheet>({ kind: 'none' })
  const [params, setParams] = useSearchParams()

  useEffect(() => {
    const wantsBulk = params.get('action') === 'bulk-assign' || params.get('bulk') === '1'
    const wantsNew = params.get('new') === '1'
    if (!wantsBulk && !wantsNew) return
    if (wantsNew && !ready) return
    setSheet(wantsBulk ? { kind: 'bulk' } : { kind: 'new' })
    const next = new URLSearchParams(params)
    next.delete('action')
    next.delete('bulk')
    next.delete('new')
    setParams(next, { replace: true })
  }, [params, setParams, ready])

  const close = useCallback(() => setSheet({ kind: 'none' }), [])
  return { sheet, open: setSheet, close }
}
