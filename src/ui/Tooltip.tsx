import { AnimatePresence, motion } from 'framer-motion'
import {
  cloneElement,
  isValidElement,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import { tooltipVariants } from './motion'

const FORWARD_REF = Symbol.for('react.forward_ref')
const MEMO = Symbol.for('react.memo')

/** Can this element receive a ref (DOM element, forwardRef, or memo(forwardRef))? */
function acceptsRef(el: ReactElement): boolean {
  const type = el.type as unknown
  if (typeof type === 'string') return true
  if (type && typeof type === 'object') {
    const tag = (type as { $$typeof?: symbol }).$$typeof
    if (tag === FORWARD_REF) return true
    if (tag === MEMO) return acceptsRef({ ...el, type: (type as { type: unknown }).type } as ReactElement)
  }
  return false
}

/** Global warm-up: once one tooltip has shown, neighbours open instantly. */
let warmUntil = 0
const OPEN_DELAY = 450
const WARM_WINDOW = 600

/** The tooltip grows out of the edge that faces its trigger. */
const ORIGIN = { top: 'bottom center', bottom: 'top center', left: 'center right', right: 'center left' } as const

export interface TooltipProps {
  content: ReactNode
  /**
   * The trigger: ideally one focusable element (button, link) or a component
   * that forwards its ref. Anything else (text, a component without a ref) is
   * wrapped in an inline <span> that carries the hover/focus wiring.
   */
  children: ReactNode
  side?: 'top' | 'bottom' | 'left' | 'right'
  /** Optional keyboard shortcut hint shown after the text. */
  shortcut?: string
  disabled?: boolean
}

/**
 * Tooltip — a short ink label for icon-only controls and truncated text.
 * Opens on hover after 450 ms (instantly while "warm"), and immediately on
 * keyboard focus; Esc closes. The trigger gets aria-describedby. Rendered in
 * a portal so overflow-hidden parents never clip it. Never put interactive
 * content in a tooltip — use a popover/menu instead.
 */
export default function Tooltip({ content, children, side = 'top', shortcut, disabled = false }: TooltipProps) {
  const id = useId()
  const triggerRef = useRef<HTMLElement | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null)

  const show = useCallback(
    (immediate = false) => {
      if (disabled) return
      window.clearTimeout(timer.current)
      if (immediate || Date.now() < warmUntil) setOpen(true)
      else timer.current = window.setTimeout(() => setOpen(true), OPEN_DELAY)
    },
    [disabled],
  )

  const hide = useCallback(() => {
    window.clearTimeout(timer.current)
    setOpen((was) => {
      if (was) warmUntil = Date.now() + WARM_WINDOW
      return false
    })
  }, [])

  useEffect(() => () => window.clearTimeout(timer.current), [])

  useLayoutEffect(() => {
    if (!open || !triggerRef.current) return
    const r = triggerRef.current.getBoundingClientRect()
    const gap = 8
    const p =
      side === 'bottom'
        ? { x: r.left + r.width / 2, y: r.bottom + gap }
        : side === 'left'
          ? { x: r.left - gap, y: r.top + r.height / 2 }
          : side === 'right'
            ? { x: r.right + gap, y: r.top + r.height / 2 }
            : { x: r.left + r.width / 2, y: r.top - gap }
    setPos(p)
  }, [open, side])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') hide()
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('scroll', hide, true)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('scroll', hide, true)
    }
  }, [open, hide])

  const child: ReactElement =
    isValidElement(children) && acceptsRef(children) ? (
      children
    ) : (
      <span className="inline-flex max-w-full">{children}</span>
    )
  const childProps = child.props as Record<string, unknown> & { ref?: unknown }
  const trigger = cloneElement(child as ReactElement<Record<string, unknown>>, {
    ref: (node: HTMLElement | null) => {
      triggerRef.current = node
      const r = (child as unknown as { ref?: ((el: HTMLElement | null) => void) | { current: unknown } | null }).ref
      if (typeof r === 'function') r(node)
      else if (r) r.current = node
    },
    'aria-describedby': open ? id : (childProps['aria-describedby'] as string | undefined),
    onMouseEnter: (e: React.MouseEvent) => {
      ;(childProps.onMouseEnter as ((e: React.MouseEvent) => void) | undefined)?.(e)
      show()
    },
    onMouseLeave: (e: React.MouseEvent) => {
      ;(childProps.onMouseLeave as ((e: React.MouseEvent) => void) | undefined)?.(e)
      hide()
    },
    onFocus: (e: React.FocusEvent) => {
      ;(childProps.onFocus as ((e: React.FocusEvent) => void) | undefined)?.(e)
      show(true)
    },
    onBlur: (e: React.FocusEvent) => {
      ;(childProps.onBlur as ((e: React.FocusEvent) => void) | undefined)?.(e)
      hide()
    },
  })

  const translate =
    side === 'bottom'
      ? 'translate(-50%, 0)'
      : side === 'left'
        ? 'translate(-100%, -50%)'
        : side === 'right'
          ? 'translate(0, -50%)'
          : 'translate(-50%, -100%)'

  return (
    <>
      {trigger}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {open && pos && (
              <div
                style={{
                  position: 'fixed',
                  left: pos.x,
                  top: pos.y,
                  transform: translate,
                  zIndex: 120,
                  pointerEvents: 'none',
                }}
              >
                <motion.div
                  id={id}
                  role="tooltip"
                  variants={tooltipVariants}
                  initial="hidden"
                  animate="visible"
                  exit="exit"
                  style={{ transformOrigin: ORIGIN[side] }}
                  className="flex max-w-[280px] items-center gap-2 rounded-control border border-[var(--tooltip-edge,transparent)] bg-[var(--bg-inverse)] px-2 py-1 text-caption font-medium text-[var(--sidebar-fg)] shadow-overlay"
                >
                  <span>{content}</span>
                  {shortcut && (
                    <span className="rounded-[var(--radius-xs)] bg-white/10 px-1 font-mono text-micro text-[var(--sidebar-fg-muted)]">
                      {shortcut}
                    </span>
                  )}
                </motion.div>
              </div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </>
  )
}
