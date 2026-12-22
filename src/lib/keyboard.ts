/**
 * Page-level keyboard shortcuts must stay out of the way of typing and of
 * widgets that own their own keys. True when a keydown should be left alone:
 * a modifier is held, something already handled it, or focus is in a field,
 * an editable region, a dialog, a menu, a tab list or a radio group.
 */
export function isShortcutBlocked(e: KeyboardEvent): boolean {
  if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return true
  const target = e.target
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      target.closest(
        'input, textarea, select, [role="dialog"], [role="menu"], [role="tablist"], [role="radiogroup"]',
      ) !== null)
  )
}
