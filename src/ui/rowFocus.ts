import type { KeyboardEvent } from 'react'

/**
 * Arrow-key row navigation for tables whose rows open with a focusable
 * element matched by `selector` (e.g. `[data-factor-row]`). ↑ ↓ move focus
 * between those elements; Enter opens (native button). Wire it as
 * `onKeyDown={e => moveRowFocus(e, '[data-factor-row]')}` on each one.
 */
export function moveRowFocus(e: KeyboardEvent<HTMLElement>, selector: string): void {
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
  const rows = Array.from(document.querySelectorAll<HTMLElement>(selector))
  const j = rows.indexOf(e.currentTarget) + (e.key === 'ArrowDown' ? 1 : -1)
  if (j < 0 || j >= rows.length) return
  e.preventDefault()
  rows[j].focus()
}
