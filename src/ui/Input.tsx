import { InputHTMLAttributes, forwardRef, useId } from 'react'
import { controlClass } from './Field'

interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> {
  label?: string
  error?: string
  hint?: string
  icon?: React.ReactNode
  /** sm 28 · md 32 (default) · lg 44 (auth and executive forms). */
  size?: 'sm' | 'md' | 'lg'
}

/**
 * Input — label, optional leading icon, hint or error (announced via
 * aria-describedby). Styling comes from `controlClass` so Select, Textarea
 * and raw controls in pages match exactly.
 */
const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ label, error, hint, icon, className = '', id, size = 'md', ...props }, ref) => {
    const auto = useId()
    const inputId = id ?? auto
    const msgId = `${inputId}-msg`
    return (
      <div className={className}>
        {label && (
          <label htmlFor={inputId} className="mb-1.5 block text-small font-medium text-[var(--text-secondary)]">
            {label}
          </label>
        )}
        <div className="relative">
          {icon && (
            <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-tertiary)] [&>svg]:h-4 [&>svg]:w-4">
              {icon}
            </span>
          )}
          <input
            ref={ref}
            id={inputId}
            aria-invalid={error ? true : props['aria-invalid']}
            aria-describedby={error || hint ? msgId : props['aria-describedby']}
            className={controlClass({ size, invalid: Boolean(error), withIcon: Boolean(icon) })}
            {...props}
          />
        </div>
        {error && (
          <p id={msgId} className="mt-1.5 text-caption text-[var(--status-danger)]">
            {error}
          </p>
        )}
        {hint && !error && (
          <p id={msgId} className="mt-1.5 text-caption text-[var(--text-tertiary)]">
            {hint}
          </p>
        )}
      </div>
    )
  },
)

Input.displayName = 'Input'
export default Input
