import type { ButtonHTMLAttributes } from 'react'

export interface SwitchProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onChange' | 'role' | 'type'> {
  checked: boolean
  onChange: (checked: boolean) => void
  /** Accessible name when no visible `<label htmlFor>` points at it. */
  label?: string
}

/**
 * Switch — an on/off setting that takes effect at once (for a choice that is
 * saved with a form, use a checkbox). A `button role="switch"`: Space and
 * Enter toggle it. 36 × 20; the track fills with the accent, the thumb slides
 * in 180 ms and stretches slightly while pressed (`.nx-switch` in index.css).
 */
export default function Switch({ checked, onChange, label, className = '', disabled, ...rest }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`nx-switch ${className}`}
      {...rest}
    >
      <span aria-hidden className="nx-switch-thumb" />
    </button>
  )
}
