import { useEffect, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { Loader2, X } from 'lucide-react'
import { dur, ease } from './motion'

export interface BulkActionBarProps {
  /** Selected rows; the bar shows while > 0. */
  count: number
  /** "3 selected" (pluralised by the caller). */
  countLabel: string
  /** Name of the × button ("Clear selection"). */
  clearLabel: string
  onClear: () => void
  /** Accessible name of the toolbar; defaults to `countLabel`. */
  'aria-label'?: string
  /** BulkAction buttons (and any inline form the page needs). */
  children: ReactNode
}

/**
 * BulkActionBar — the floating ink toolbar for multi-select tables. Slides up
 * while rows are selected, renders into <body> so no container clips it, and
 * Esc clears the selection unless a dialog or menu owns the key.
 *
 *   <BulkActionBar count={n} countLabel={t('…selected', { count: n })} clearLabel={t('…clear')} onClear={clear}>
 *     <BulkAction icon={<Trash2 />} tone="danger" onClick={remove}>Remove</BulkAction>
 *   </BulkActionBar>
 */
export default function BulkActionBar({
  count,
  countLabel,
  clearLabel,
  onClear,
  'aria-label': ariaLabel,
  children,
}: BulkActionBarProps) {
  useEffect(() => {
    if (count === 0) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      if (document.querySelector('[role="dialog"], [role="menu"]')) return
      onClear()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [count, onClear])

  if (typeof document === 'undefined') return null
  return createPortal(
    <AnimatePresence>
      {count > 0 && (
        <motion.div
          key="bulk-bar"
          role="toolbar"
          aria-label={ariaLabel ?? countLabel}
          initial={{ opacity: 0, transform: 'translateY(16px)' }}
          animate={{ opacity: 1, transform: 'translateY(0px)', transition: { duration: dur.base, ease: ease.out } }}
          exit={{ opacity: 0, transform: 'translateY(16px)', transition: { duration: dur.fast, ease: ease.out } }}
          className="fixed inset-x-3 bottom-[max(16px,env(safe-area-inset-bottom))] z-[60] mx-auto w-fit max-w-[calc(100vw-24px)]"
        >
          <div className="flex flex-wrap items-center gap-1 rounded-[var(--radius-xl)] bg-[var(--bg-inverse)] py-1.5 pl-3 pr-1.5 text-[var(--sidebar-fg)] shadow-[var(--shadow-overlay)]">
            <span className="mr-2 whitespace-nowrap text-small font-medium tabular-nums" aria-live="polite">
              {countLabel}
            </span>
            <span aria-hidden className="mx-1 h-5 w-px bg-[var(--sidebar-divider)]" />
            {children}
            <button
              type="button"
              onClick={onClear}
              aria-label={clearLabel}
              title={clearLabel}
              className={`${ACTION} w-8 justify-center !px-0 text-[var(--sidebar-fg-muted)] hover:text-[var(--sidebar-fg)]`}
            >
              <X className="h-4 w-4" aria-hidden />
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}

const ACTION =
  'pressable inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-[var(--radius-md)] px-3 text-small font-medium transition-colors hover:bg-[var(--sidebar-hover-bg)] disabled:cursor-not-allowed disabled:opacity-50 [&_svg]:h-4 [&_svg]:w-4'

const TONE = {
  default: '',
  danger: 'text-[var(--sidebar-warn)]',
  accent: 'bg-[var(--sidebar-accent)] text-[var(--bg-inverse)] hover:!bg-[var(--sidebar-accent)]',
} as const

/** An action inside BulkActionBar (ink surface). `accent` for the one confirm step, `danger` for removal. */
export function BulkAction({
  onClick,
  icon,
  children,
  tone = 'default',
  disabled,
  busy = false,
  type = 'button',
}: {
  onClick?: () => void
  icon?: ReactNode
  children: ReactNode
  tone?: keyof typeof TONE
  disabled?: boolean
  /** Spinner in place of the icon; disables the button. */
  busy?: boolean
  type?: 'button' | 'submit'
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      className={`${ACTION} ${TONE[tone]}`}
    >
      {busy ? (
        <Loader2 className="animate-spin" aria-hidden />
      ) : (
        icon && (
          <span aria-hidden className="inline-flex">
            {icon}
          </span>
        )
      )}
      {children}
    </button>
  )
}
