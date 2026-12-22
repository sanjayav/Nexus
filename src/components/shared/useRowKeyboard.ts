import { useEffect, useRef } from 'react'
import { isShortcutBlocked } from '../../lib/keyboard'

export interface RowKeyboardOptions {
  /**
   * Data attribute carried by each row's focusable button, holding the row id
   * (e.g. `inbox-row` for `<button data-inbox-row={id}>`).
   */
  rowAttribute: string
  /** Single-letter actions on the focused row, e.g. `{ e: id => markRead(id) }`. */
  actions?: Partial<Record<string, (id: string) => void>>
}

/**
 * List keyboard model: J / ↓ next row, K / ↑ previous row, Enter opens (the
 * row is a native button), plus single-letter actions on the focused row.
 * Ignored while typing, with modifiers held, or inside dialogs, menus and tab
 * lists. Focus moves instantly — keyboard actions are never animated.
 *
 * Rows are looked up in the DOM under the returned ref on every key press,
 * so rows that come and go never leave stale references behind.
 */
export function useRowKeyboard<T extends HTMLElement = HTMLDivElement>({
  rowAttribute,
  actions = {},
}: RowKeyboardOptions) {
  const root = useRef<T>(null)
  const latest = useRef(actions)
  useEffect(() => {
    latest.current = actions
  })

  useEffect(() => {
    const dataKey = rowAttribute.replace(/-([a-z])/g, (_m, c: string) => c.toUpperCase())
    const onKey = (e: KeyboardEvent) => {
      if (isShortcutBlocked(e)) return
      const rows = Array.from(root.current?.querySelectorAll<HTMLButtonElement>(`button[data-${rowAttribute}]`) ?? [])
      const i = document.activeElement instanceof HTMLButtonElement ? rows.indexOf(document.activeElement) : -1
      const key = e.key.toLowerCase()
      if (key === 'j' || key === 'arrowdown' || key === 'k' || key === 'arrowup') {
        if (rows.length === 0) return
        e.preventDefault()
        const step = key === 'j' || key === 'arrowdown' ? 1 : -1
        rows[i < 0 ? 0 : Math.max(0, Math.min(rows.length - 1, i + step))]?.focus()
        return
      }
      const action = latest.current[key]
      if (!action || i < 0) return
      const id = rows[i]?.dataset[dataKey]
      if (!id) return
      e.preventDefault()
      action(id)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [rowAttribute])

  return root
}
