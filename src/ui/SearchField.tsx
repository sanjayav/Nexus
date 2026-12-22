import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { Search, X } from 'lucide-react'
import { controlClass } from './Field'
import IconButton from './IconButton'
import Kbd from './Kbd'

/** True when a key press belongs to a text control (so `/` types a slash there). */
function isEditable(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false
  return el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)
}

export interface SearchFieldProps {
  value: string
  onChange: (v: string) => void
  /** Also the accessible name. */
  placeholder: string
  /** Name of the clear (×) button; defaults to "Clear search". */
  clearLabel?: string
  /**
   * `/` from anywhere on the page focuses the box (default on). Turn it off
   * when a page has more than one search field — only one may own the key.
   */
  shortcut?: boolean
  className?: string
}

/**
 * SearchField — the table/list search box: leading icon, clear button, Esc
 * clears, and `/` from anywhere on the page focuses it (the hint shows while
 * the box is empty and unfocused). Not inside dialogs: an open dialog owns `/`.
 */
export default function SearchField({
  value,
  onChange,
  placeholder,
  clearLabel,
  shortcut = true,
  className = '',
}: SearchFieldProps) {
  const { t } = useTranslation()
  const ref = useRef<HTMLInputElement>(null)
  const clear = clearLabel ?? t('ui.search.clear')

  useEffect(() => {
    if (!shortcut) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey || isEditable(e.target)) return
      if (document.querySelector('[role="dialog"]')) return
      e.preventDefault()
      ref.current?.focus()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [shortcut])

  return (
    <div className={`group relative ${className}`}>
      <Search
        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-tertiary)]"
        aria-hidden
      />
      <input
        ref={ref}
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && value) {
            e.stopPropagation()
            onChange('')
          }
        }}
        placeholder={placeholder}
        aria-label={placeholder}
        aria-keyshortcuts={shortcut ? '/' : undefined}
        className={`${controlClass({ size: 'sm', withIcon: true })} pr-9 [&::-webkit-search-cancel-button]:hidden`}
      />
      {value ? (
        <span className="absolute right-1 top-1/2 inline-flex -translate-y-1/2">
          <IconButton
            size="sm"
            label={clear}
            icon={<X aria-hidden />}
            onClick={() => {
              onChange('')
              ref.current?.focus()
            }}
          />
        </span>
      ) : (
        shortcut && (
          <span
            className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 group-focus-within:hidden"
            aria-hidden
          >
            <Kbd>/</Kbd>
          </span>
        )
      )}
    </div>
  )
}
