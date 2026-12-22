import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useId, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { X } from 'lucide-react'
import { dialogVariants, overlayVariants } from './motion'

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

export interface DialogProps {
  open: boolean
  onClose: () => void
  title: ReactNode
  description?: ReactNode
  children?: ReactNode
  /** Buttons, right-aligned (stacked on mobile). */
  footer?: ReactNode
  /** sm 400 · md 520 (default) · lg 680 · xl 880 */
  size?: 'sm' | 'md' | 'lg' | 'xl'
  /** Blocks Esc / scrim close while an action runs. */
  busy?: boolean
  /** Optional leading visual (icon medallion, illustration). */
  media?: ReactNode
  /** Element to focus on open (defaults to the first field, else the panel). */
  initialFocusRef?: React.RefObject<HTMLElement>
  /** Hide the × button (the footer must then offer a way out). */
  hideClose?: boolean
  className?: string
}

const WIDTH: Record<NonNullable<DialogProps['size']>, string> = {
  sm: 'sm:max-w-[400px]',
  md: 'sm:max-w-[520px]',
  lg: 'sm:max-w-[680px]',
  xl: 'sm:max-w-[880px]',
}

/**
 * Dialog — a centred modal for a focused decision or short form.
 * Accessible: role="dialog" + aria-modal, labelled by the title and
 * described by the description; focus moves in, is trapped, and returns to
 * the trigger; Esc and the scrim close it unless `busy`. Body scroll locks.
 * For destructive confirmations use `ConfirmSheet`/`useConfirm`; for long
 * forms use `SideSheet`.
 */
export default function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'md',
  busy = false,
  media,
  initialFocusRef,
  hideClose = false,
  className = '',
}: DialogProps) {
  const { t } = useTranslation()
  const titleId = useId()
  const descId = useId()
  const panelRef = useRef<HTMLDivElement>(null)
  const returnFocus = useRef<HTMLElement | null>(null)

  useEffect(() => {
    if (!open) return
    returnFocus.current = document.activeElement as HTMLElement | null
    const raf = requestAnimationFrame(() => {
      const target =
        initialFocusRef?.current ??
        panelRef.current?.querySelector<HTMLElement>(
          'input:not([disabled]), select:not([disabled]), textarea:not([disabled])',
        ) ??
        panelRef.current
      target?.focus()
    })
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      cancelAnimationFrame(raf)
      document.body.style.overflow = prev
      returnFocus.current?.focus?.()
    }
  }, [open, initialFocusRef])

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation()
      if (!busy) onClose()
      return
    }
    if (e.key !== 'Tab') return
    const nodes = Array.from(panelRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])
    if (!nodes.length) {
      e.preventDefault()
      return
    }
    const first = nodes[0]
    const last = nodes[nodes.length - 1]
    if (e.shiftKey && (document.activeElement === first || document.activeElement === panelRef.current)) {
      e.preventDefault()
      last.focus()
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault()
      first.focus()
    }
  }

  if (typeof document === 'undefined') return null

  return createPortal(
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-[80] flex items-end justify-center sm:items-center sm:p-6"
          onKeyDown={onKeyDown}
        >
          <motion.div
            aria-hidden
            className="absolute inset-0 bg-[var(--bg-overlay)]"
            variants={overlayVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            onClick={() => !busy && onClose()}
          />
          <motion.div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            aria-describedby={description ? descId : undefined}
            tabIndex={-1}
            variants={dialogVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            className={`relative flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-[var(--radius-2xl)] bg-[var(--bg-elevated)] shadow-[var(--shadow-overlay)] outline-none sm:rounded-[var(--radius-2xl)] ${WIDTH[size]} ${className}`}
          >
            <div className="flex items-start gap-4 px-6 pb-1 pt-6">
              {media && <div className="flex-shrink-0">{media}</div>}
              <div className="min-w-0 flex-1 pr-6">
                <h2 id={titleId} className="type-h2 text-[var(--text-primary)]">
                  {title}
                </h2>
                {description && (
                  <div id={descId} className="mt-1.5 text-small text-[var(--text-secondary)] text-pretty">
                    {description}
                  </div>
                )}
              </div>
            </div>
            {!hideClose && (
              <button
                type="button"
                onClick={onClose}
                disabled={busy}
                aria-label={t('common.close')}
                className="absolute right-3.5 top-3.5 inline-flex h-8 w-8 items-center justify-center rounded-[var(--radius-md)] text-[var(--text-tertiary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] disabled:opacity-40"
              >
                <X className="h-4 w-4" />
              </button>
            )}
            {children && <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">{children}</div>}
            {footer && (
              <div className="flex flex-col-reverse gap-2 border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-6 py-3.5 sm:flex-row sm:justify-end">
                {footer}
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  )
}
