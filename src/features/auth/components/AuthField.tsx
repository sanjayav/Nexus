import { forwardRef, type InputHTMLAttributes, type ReactNode } from 'react'
import { controlClass } from '../../../ui'

/**
 * AuthField — labelled input for the public auth forms, on the kit's control
 * styling. `lg` (44 px, the default) suits the two-field sign-in; `md` is the
 * 32 px control for longer forms such as sign-up (44 px and 16 px type on a
 * phone, so it stays a touch target and iOS does not zoom). Label above
 * (sentence case, never uppercased — CJK safe), optional fixed prefix (a
 * dialling code), optional `inset` control inside the field's right edge
 * (show / hide password), optional trailing slot beside it ("Send code"),
 * inline error. On focus the label turns to ink and the ring eases in
 * (auth.css).
 */
interface AuthFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'prefix' | 'size'> {
  id: string
  label: ReactNode
  prefix?: ReactNode
  trailing?: ReactNode
  /** A small control drawn inside the field, at its right edge. */
  inset?: ReactNode
  size?: 'md' | 'lg'
  /** Right side of the label row (e.g. "Forgot password?"). */
  labelAside?: ReactNode
  error?: string | null
  hint?: ReactNode
}

const AuthField = forwardRef<HTMLInputElement, AuthFieldProps>(function AuthField(
  { id, label, prefix, trailing, inset, size = 'lg', labelAside, error, hint, className = '', ...rest },
  ref,
) {
  const errId = error ? `${id}-err` : undefined
  const hintId = hint ? `${id}-hint` : undefined
  const describedBy = [rest['aria-describedby'], errId, hintId].filter(Boolean).join(' ') || undefined

  return (
    <div className="auth-field">
      <div className={`flex items-baseline justify-between gap-3 ${size === 'md' ? 'mb-1' : 'mb-1.5'}`}>
        <label htmlFor={id} className="auth-label text-small font-medium text-[var(--text-secondary)]">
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
            className={`auth-control ${controlClass({ size, invalid: Boolean(error) })} ${size === 'md' ? 'max-sm:!h-11 max-sm:!text-[16px]' : ''} ${prefix ? '!pl-[58px]' : '!pl-3'} ${inset ? '!pr-10' : '!pr-3'} ${className}`}
          />
          {inset && <span className="absolute inset-y-0 right-1 flex items-center">{inset}</span>}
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
