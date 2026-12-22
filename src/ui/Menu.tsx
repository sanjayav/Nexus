import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { popoverVariants } from './motion'

export interface MenuItem {
  id: string
  label: ReactNode
  /** Second line, quiet. */
  hint?: ReactNode
  icon?: ReactNode
  /** Right-aligned keyboard hint or check mark. */
  trailing?: ReactNode
  onSelect?: () => void
  disabled?: boolean
  danger?: boolean
}

export type MenuEntry =
  MenuItem | { id: string; separator: true } | { id: string; heading: ReactNode } | { id: string; content: ReactNode }

export interface MenuProps {
  /** Render prop for the trigger; spread `props` onto a button. */
  trigger: (props: {
    ref: (el: HTMLButtonElement | null) => void
    onClick: () => void
    'aria-haspopup': 'menu'
    'aria-expanded': boolean
    'aria-controls': string
  }) => ReactNode
  items: MenuEntry[]
  align?: 'start' | 'end'
  side?: 'bottom' | 'top'
  /** Min width in px (default 220). */
  width?: number
  /** Optional header block (e.g. signed-in user). */
  header?: ReactNode
  'aria-label'?: string
  /** Classes for the positioning wrapper (e.g. `w-full` for a full-width trigger). */
  className?: string
  /**
   * Render the panel in a portal with fixed positioning, so a clipping parent
   * (TableFrame's `overflow: auto`, a scrolling sheet) cannot cut it off. It
   * opens on `side`, flips when there is no room, and closes on scroll/resize.
   */
  portal?: boolean
}

const GAP = 6

const isItem = (e: MenuEntry): e is MenuItem => !('separator' in e) && !('heading' in e) && !('content' in e)

/**
 * Menu — a dropdown of actions. Keyboard: Enter/Space/↓ open, ↑↓ move,
 * Home/End, Enter selects, Esc / Tab / outside click close and return focus.
 * Origin-aware scale-in from the trigger (180 ms); no animation on the items.
 */
export default function Menu({
  trigger,
  items,
  align = 'end',
  side = 'bottom',
  width = 220,
  header,
  'aria-label': ariaLabel,
  className = '',
  portal = false,
}: MenuProps) {
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState<{ top: number; left: number; up: boolean } | null>(null)
  const [active, setActive] = useState(-1)
  const id = useId()
  const btn = useRef<HTMLButtonElement | null>(null)
  const panel = useRef<HTMLDivElement | null>(null)
  const actionable = items.filter(isItem).filter((i) => !i.disabled)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (panel.current?.contains(e.target as Node) || btn.current?.contains(e.target as Node)) return
      setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  useEffect(() => {
    if (open) requestAnimationFrame(() => panel.current?.focus())
  }, [open])

  // Portalled panel: fixed position from the trigger's box, flipped when it would overflow.
  useLayoutEffect(() => {
    if (!portal || !open || !btn.current) return
    const r = btn.current.getBoundingClientRect()
    const h = panel.current?.offsetHeight ?? 200
    const w = Math.max(width, panel.current?.offsetWidth ?? width)
    const below = r.bottom + GAP + h <= window.innerHeight
    const above = r.top - GAP - h >= 0
    const up = side === 'top' ? above || !below : !below && above
    const left = align === 'end' ? r.right - w : r.left
    setPos({
      top: up ? r.top - GAP - h : r.bottom + GAP,
      left: Math.min(Math.max(8, left), window.innerWidth - w - 8),
      up,
    })
  }, [portal, open, side, align, width])

  useEffect(() => {
    if (!portal || !open) return
    const onMove = (e: Event) => {
      if (e.target instanceof Node && panel.current?.contains(e.target)) return
      setOpen(false)
      setActive(-1)
    }
    window.addEventListener('scroll', onMove, true)
    window.addEventListener('resize', onMove)
    return () => {
      window.removeEventListener('scroll', onMove, true)
      window.removeEventListener('resize', onMove)
    }
  }, [portal, open])

  const close = (refocus = true) => {
    setOpen(false)
    setActive(-1)
    if (refocus) btn.current?.focus()
  }

  const select = (item: MenuItem) => {
    close()
    item.onSelect?.()
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      close()
      return
    }
    if (e.key === 'Tab') {
      close(false)
      return
    }
    if (!actionable.length) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive((a) => (a + 1) % actionable.length)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((a) => (a <= 0 ? actionable.length - 1 : a - 1))
    } else if (e.key === 'Home') {
      e.preventDefault()
      setActive(0)
    } else if (e.key === 'End') {
      e.preventDefault()
      setActive(actionable.length - 1)
    } else if ((e.key === 'Enter' || e.key === ' ') && active >= 0) {
      e.preventDefault()
      select(actionable[active])
    }
  }

  const up = portal ? (pos?.up ?? side === 'top') : side === 'top'
  const origin = `${up ? 'bottom' : 'top'} ${align === 'end' ? 'right' : 'left'}`

  const panelTree = (
    <AnimatePresence>
      {open && (
        // The presence child carries no ref (framer-motion reads child refs
        // in a way React 18 warns about); the focusable menu sits inside.
        <motion.div
          variants={popoverVariants}
          initial="hidden"
          animate="visible"
          exit="exit"
          style={
            portal
              ? {
                  position: 'fixed',
                  top: pos?.top ?? -9999,
                  left: pos?.left ?? -9999,
                  minWidth: width,
                  zIndex: 70,
                  transformOrigin: origin,
                }
              : { minWidth: width, transformOrigin: origin }
          }
          className={
            portal
              ? ''
              : `absolute z-[70] ${side === 'top' ? 'bottom-full mb-1.5' : 'top-full mt-1.5'} ${align === 'end' ? 'right-0' : 'left-0'}`
          }
        >
          <div
            ref={panel}
            id={id}
            role="menu"
            aria-label={ariaLabel}
            tabIndex={-1}
            onKeyDown={onKeyDown}
            className="rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-[var(--bg-elevated)] p-1 shadow-[var(--shadow-overlay)] outline-none"
          >
            {header && <div className="border-b border-[var(--border-subtle)] px-2.5 pb-2 pt-1.5 mb-1">{header}</div>}
            {items.map((entry) => {
              if ('separator' in entry)
                return <div key={entry.id} role="separator" className="my-1 h-px bg-[var(--border-subtle)]" />
              if ('heading' in entry)
                return (
                  <div key={entry.id} className="px-2.5 pb-1 pt-2 text-caption font-medium text-[var(--text-tertiary)]">
                    {entry.heading}
                  </div>
                )
              if ('content' in entry)
                return (
                  <div key={entry.id} className="px-2.5 py-1.5">
                    {entry.content}
                  </div>
                )
              const idx = actionable.indexOf(entry)
              const hot = idx === active
              return (
                <button
                  key={entry.id}
                  type="button"
                  role="menuitem"
                  disabled={entry.disabled}
                  tabIndex={-1}
                  onMouseEnter={() => setActive(idx)}
                  onClick={() => select(entry)}
                  className={`flex w-full items-center gap-2.5 rounded-[6px] px-2.5 py-1.5 text-left text-small transition-colors duration-micro disabled:cursor-not-allowed disabled:opacity-40
                  ${hot ? 'bg-[var(--bg-hover)]' : ''} ${entry.danger ? 'text-[var(--status-danger)]' : 'text-[var(--text-primary)]'}`}
                >
                  {entry.icon && (
                    <span
                      className={`flex-shrink-0 [&>svg]:h-4 [&>svg]:w-4 ${entry.danger ? '' : 'text-[var(--text-tertiary)]'}`}
                    >
                      {entry.icon}
                    </span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{entry.label}</span>
                    {entry.hint && (
                      <span className="block truncate text-caption text-[var(--text-tertiary)]">{entry.hint}</span>
                    )}
                  </span>
                  {entry.trailing && (
                    <span className="flex-shrink-0 text-caption text-[var(--text-tertiary)]">{entry.trailing}</span>
                  )}
                </button>
              )
            })}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )

  return (
    <div className={`relative inline-flex ${className}`}>
      {trigger({
        ref: (el) => {
          btn.current = el
        },
        onClick: () => {
          if (open) {
            close(false)
            return
          }
          setOpen(true)
          setActive(-1)
        },
        'aria-haspopup': 'menu',
        'aria-expanded': open,
        'aria-controls': id,
      })}
      {portal && typeof document !== 'undefined' ? createPortal(panelTree, document.body) : panelTree}
    </div>
  )
}
