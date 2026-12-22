import { useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AnimatePresence, motion } from 'framer-motion'
import { Check, ChevronDown } from 'lucide-react'
import { popoverVariants } from './motion'

export interface MultiSelectOption {
  value: string
  label: string
  /** Quiet mono second line (a code, an id). */
  hint?: string
}

export interface MultiSelectFilterProps {
  /** Trigger text and the group's accessible name ("Event type"). */
  label: string
  options: MultiSelectOption[]
  selected: string[]
  onChange: (next: string[]) => void
  /** Footer action that empties the selection; defaults to "Clear selection". */
  clearLabel?: string
}

/**
 * MultiSelectFilter — a compact multi-select for table toolbars: the trigger
 * shows the label and how many values are on; the popover lists checkable
 * options and stays open while you pick. Escape or a click outside closes it.
 */
export default function MultiSelectFilter({ label, options, selected, onChange, clearLabel }: MultiSelectFilterProps) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const listId = useId()

  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false)
        triggerRef.current?.focus()
      }
    }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const toggle = (v: string) => onChange(selected.includes(v) ? selected.filter((x) => x !== v) : [...selected, v])
  const active = selected.length > 0

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls={listId}
        aria-haspopup="true"
        className={`inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-[var(--radius-md)] border px-2.5 text-small transition-colors duration-micro ${
          active
            ? 'border-[var(--color-brand-line)] bg-[var(--color-brand-soft)] text-[var(--text-primary)]'
            : 'border-[var(--border-default)] bg-[var(--bg-primary)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
        }`}
      >
        {label}
        {active && (
          <span className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[var(--btn-primary-bg)] px-1 text-micro font-semibold tabular-nums text-[var(--btn-primary-fg)]">
            {selected.length}
          </span>
        )}
        <ChevronDown
          className={`h-3.5 w-3.5 text-[var(--text-tertiary)] transition-transform duration-fast ease-out ${open ? 'rotate-180' : ''}`}
          aria-hidden
        />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            id={listId}
            role="group"
            aria-label={label}
            variants={popoverVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            style={{ transformOrigin: 'top left' }}
            className="absolute left-0 top-[calc(100%+6px)] z-30 w-[280px] overflow-hidden rounded-[var(--radius-xl)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] shadow-[var(--shadow-overlay)]"
          >
            <ul className="max-h-[320px] overflow-y-auto p-1">
              {options.map((o) => {
                const on = selected.includes(o.value)
                return (
                  <li key={o.value}>
                    <label className="flex cursor-pointer items-start gap-2.5 rounded-[var(--radius-md)] px-2.5 py-2 hover:bg-[var(--bg-hover)]">
                      <input type="checkbox" checked={on} onChange={() => toggle(o.value)} className="sr-only" />
                      <span
                        aria-hidden
                        className={`mt-0.5 flex h-4 w-4 flex-shrink-0 items-center justify-center rounded-[4px] border ${
                          on
                            ? 'border-[var(--btn-primary-bg)] bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)]'
                            : 'border-[var(--border-strong)]'
                        }`}
                      >
                        {on && <Check className="h-3 w-3" strokeWidth={3} />}
                      </span>
                      <span className="min-w-0">
                        <span className="block text-small text-[var(--text-primary)]">{o.label}</span>
                        {o.hint && (
                          <code className="block truncate font-mono text-caption text-[var(--text-tertiary)]">
                            {o.hint}
                          </code>
                        )}
                      </span>
                    </label>
                  </li>
                )
              })}
            </ul>
            {active && (
              <div className="border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-1">
                <button
                  type="button"
                  onClick={() => onChange([])}
                  className="w-full rounded-[var(--radius-md)] px-2.5 py-1.5 text-left text-small text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                >
                  {clearLabel ?? t('ui.filter.clear')}
                </button>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
