import { forwardRef, useEffect, useImperativeHandle, useRef, type InputHTMLAttributes } from 'react'

export interface CheckProps extends Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'type' | 'onChange' | 'aria-label' | 'size'
> {
  checked: boolean
  /** "Some but not all" — shown as a dash; screen readers hear "mixed". */
  indeterminate?: boolean
  onChange: (checked: boolean) => void
  /** Accessible name (the box has no visible label in tables). */
  label: string
  /**
   * `cell` (default) — a 36 px hit area around the 16 px box, for selection
   * columns. `bare` — only the box, for lists that lay out their own row.
   */
  variant?: 'cell' | 'bare'
}

/**
 * Check — the selection checkbox for tables and lists (select row / select
 * all / select group). A native input in the brand accent, so keyboard,
 * forms and assistive tech behave natively; `indeterminate` is set on the
 * DOM node (it has no HTML attribute).
 */
const Check = forwardRef<HTMLInputElement, CheckProps>(function Check(
  { checked, indeterminate = false, onChange, label, variant = 'cell', className = '', ...rest },
  ref,
) {
  const inner = useRef<HTMLInputElement>(null)
  useImperativeHandle(ref, () => inner.current as HTMLInputElement)
  useEffect(() => {
    if (inner.current) inner.current.indeterminate = indeterminate && !checked
  }, [indeterminate, checked])

  const input = (
    <input
      ref={inner}
      type="checkbox"
      checked={checked}
      onChange={(e) => onChange(e.target.checked)}
      aria-label={label}
      className={`h-4 w-4 flex-shrink-0 cursor-pointer rounded-[var(--radius-xs)] accent-[var(--color-brand)] disabled:cursor-not-allowed ${variant === 'bare' ? className : ''}`}
      {...rest}
    />
  )
  if (variant === 'bare') return input
  return (
    <label
      className={`-my-2 inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-[var(--radius-md)] hover:bg-[var(--bg-active)] ${className}`}
    >
      {input}
    </label>
  )
})

export default Check
