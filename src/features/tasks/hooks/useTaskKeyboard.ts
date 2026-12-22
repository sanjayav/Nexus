import { useCallback, useEffect, useRef, useState } from 'react'
import type { TaskListState } from './useTaskListState'

/**
 * My Tasks keyboard model (shown in the shortcuts dialog):
 *   j / k     next / previous task (list view)
 *   Enter     open or close the focused task
 *   1 2 3     list / board / calendar
 *   ?         shortcuts dialog
 *   Esc       close the open task
 * Keys are ignored while typing in a field and while the dialog is open (it
 * owns Esc). No animation is attached to any of these — they repeat all day.
 */
export function useTaskKeyboard(
  state: TaskListState,
  shortcutsOpen: boolean,
  setShortcutsOpen: (open: boolean) => void,
) {
  const { view, setView, navigable, expanded, setExpanded, toggleExpanded } = state
  const [focusIdx, setFocusIdx] = useState(0)
  /** The focus ring appears only once the user starts moving with j / k. */
  const [keyed, setKeyed] = useState(false)
  const rows = useRef(new Map<string, HTMLDivElement>())

  const registerRow = useCallback((id: string, node: HTMLDivElement | null) => {
    if (node) rows.current.set(id, node)
    else rows.current.delete(id)
  }, [])

  const scrollToRow = useCallback((id: string, block: ScrollLogicalPosition = 'nearest') => {
    requestAnimationFrame(() => rows.current.get(id)?.scrollIntoView({ block }))
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (shortcutsOpen) return
      const el = e.target instanceof HTMLElement ? e.target : null
      const tag = el?.tagName
      const editing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el?.isContentEditable === true
      if (editing && e.key !== 'Escape') return
      if (e.metaKey || e.ctrlKey || e.altKey) return

      if (e.key === '?') {
        e.preventDefault()
        setShortcutsOpen(true)
        return
      }
      if (e.key === 'Escape') {
        if (expanded) setExpanded(null)
        return
      }
      if (editing) return
      if (e.key === '1') {
        setView('list')
        return
      }
      if (e.key === '2') {
        setView('board')
        return
      }
      if (e.key === '3') {
        setView('calendar')
        return
      }
      if (view !== 'list' || navigable.length === 0) return
      const current = Math.min(focusIdx, navigable.length - 1)
      if (e.key === 'j' || e.key === 'k') {
        e.preventDefault()
        const next = !keyed
          ? current
          : e.key === 'j'
            ? Math.min(current + 1, navigable.length - 1)
            : Math.max(current - 1, 0)
        setKeyed(true)
        setFocusIdx(next)
        const a = navigable.at(next)
        if (a) scrollToRow(a.id)
      } else if (e.key === 'Enter' && keyed && (!el || el === document.body)) {
        e.preventDefault()
        const a = navigable.at(current)
        if (a) toggleExpanded(a.id)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [
    view,
    setView,
    navigable,
    focusIdx,
    keyed,
    shortcutsOpen,
    setShortcutsOpen,
    expanded,
    setExpanded,
    toggleExpanded,
    scrollToRow,
  ])

  // Clamp when the list shrinks (a submit moves a row out of the open groups).
  const idx = Math.min(focusIdx, Math.max(0, navigable.length - 1))
  const focusedId = keyed && view === 'list' ? (navigable[idx]?.id ?? null) : null

  return { focusedId, registerRow, scrollToRow }
}
