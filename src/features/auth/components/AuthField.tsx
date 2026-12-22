import { forwardRef, type InputHTMLAttributes, type ReactNode } from 'react'
import { controlClass } from '../../../ui'

/**
 * AuthField — labelled input for the public auth forms, on the kit's control
 * styling at the `lg` (44 px) size. Label above (sentence case, never
 * uppercased — CJK safe), optional fixed prefix (a dialling code), optional
 * trailing slot (e.g. "Send code"), inline error.
 */
interface AuthFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'prefix' | 'size'> {
  id: string
  label: ReactNode
  prefix?: ReactNode
  trailing?: ReactNode
  /** Right side of the label row (e.g. "Forgot password?"). */
  labelAside?: ReactNode
  error?: string | null
  hint?: ReactNode
}

const AuthField = forwardRef<HTMLInputElement, AuthFieldProps>(function AuthField(
  { id, label, prefix, trailing, labelAside, error, hint, className = '', ...rest },
  ref,
) {
  const errId = error ? `${id}-err` : undefined
  const hintId = hint ? `${id}-hint` : undefined
  const describedBy = [rest['aria-describedby'], errId, hintId].filter(Boolean).join(' ') || undefined

  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-small font-medium text-[var(--text-secondary)]">
          {label}
        </label>
        {labelAside}
      </div>
      <div className="flex items-center gap-2">
        <div className="relative min-w-0 flex-1">
          {prefix && (
            <span
              className="pointer-events-none absolute inset-y-0 left-0 flex w-12 items-center justify-center border-r border-[var(--border-default)] text-body tabular-nums text-[var(--text-secondary)]"
              aria-hidden
            >
              {prefix}
            </span>
          )}
          <input
            ref={ref}
            id={id}
            {...rest}
            aria-invalid={error ? true : rest['aria-invalid']}
            aria-describedby={describedBy}
            className={`${controlClass({ size: 'lg', invalid: Boolean(error) })} ${prefix ? '!pl-[58px]' : '!px-3'} ${className}`}
          />
        </div>
        {trailing}
      </div>
      {error && (
        <p id={errId} className="mt-1.5 text-caption text-[var(--status-danger)]">
          {error}
        </p>
      )}
      {hint && !error && (
        <p id={hintId} className="mt-1.5 text-caption text-[var(--text-tertiary)]">
          {hint}
        </p>
      )}
    </div>
  )
})

export default AuthField
