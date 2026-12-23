import {
  cloneElement,
  forwardRef,
  isValidElement,
  useId,
  type ReactElement,
  type ReactNode,
  type TextareaHTMLAttributes,
} from 'react'

/**
 * Field — label + control + hint/error, wired for assistive tech. Wrap any
 * single control; the label's htmlFor, aria-describedby and aria-invalid are
 * injected into the child.
 *
 *   <Field label={t('…name')} hint={t('…nameHint')} error={errors.name} required>
 *     <input className={controlClass()} value={name} onChange={…} />
 *   </Field>
 */
export interface FieldProps {
  label?: ReactNode
  hint?: ReactNode
  error?: ReactNode
  required?: boolean
  /** Optional trailing element on the label row (e.g. "Forgot password?"). */
  labelAside?: ReactNode
  id?: string
  className?: string
  children: ReactElement
}

export function Field({ label, hint, error, required, labelAside, id, className = '', children }: FieldProps) {
  const auto = useId()
  const childId = (isValidElement(children) && (children.props as { id?: string }).id) || id || auto
  const msgId = `${childId}-msg`
  const control = isValidElement(children)
    ? cloneElement(children as ReactElement<Record<string, unknown>>, {
        id: childId,
        'aria-invalid': error ? true : (children.props as Record<string, unknown>)['aria-invalid'],
        'aria-describedby': error || hint ? msgId : (children.props as Record<string, unknown>)['aria-describedby'],
        'aria-required': required || undefined,
      })
    : children
  return (
    <div className={className}>
      {(label || labelAside) && (
        <div className="mb-1.5 flex items-baseline justify-between gap-3">
          {label && (
            <label htmlFor={childId} className="text-small font-medium text-[var(--text-secondary)]">
              {label}
              {required && (
                <span aria-hidden className="ml-0.5 text-[var(--status-danger)]">
                  *
                </span>
              )}
            </label>
          )}
          {labelAside && <span className="text-small">{labelAside}</span>}
        </div>
      )}
      {control}
      {error ? (
        <p id={msgId} role="alert" className="mt-1.5 text-caption text-[var(--status-danger)]">
          {error}
        </p>
      ) : hint ? (
        <p id={msgId} className="mt-1.5 text-caption text-[var(--text-tertiary)]">
          {hint}
        </p>
      ) : null}
    </div>
  )
}

/**
 * Shared control styling (input, select, textarea). 32 px tall (28 at `sm`,
 * 44 at `lg` for auth forms), a 3:1 edge, accent focus ring, red border
 * when invalid. Resting shadow from `--shadow-control` (light only).
 */
export function controlClass({
  size = 'md',
  invalid = false,
  withIcon = false,
}: { size?: 'sm' | 'md' | 'lg'; invalid?: boolean; withIcon?: boolean } = {}) {
  const h = size === 'sm' ? 'h-7 text-small' : size === 'lg' ? 'h-11 text-body' : 'h-8 text-body sm:text-small'
  return [
    'w-full px-2.5 rounded-control bg-[var(--bg-primary)] text-[var(--text-primary)] shadow-[var(--shadow-control)]',
    'border placeholder:text-[var(--text-quaternary)]',
    'transition-[border-color,box-shadow] duration-micro ease-out',
    'focus:outline-none focus-visible:outline-none focus:border-[var(--border-focus)] focus:shadow-[0_0_0_3px_var(--color-accent-tint)]',
    'disabled:cursor-not-allowed disabled:bg-[var(--bg-secondary)] disabled:text-[var(--text-tertiary)]',
    invalid
      ? 'border-[var(--status-danger)] focus:border-[var(--status-danger)] focus:shadow-[0_0_0_3px_var(--status-danger-soft)]'
      : 'border-[var(--border-control)] hover:border-[var(--text-tertiary)]',
    withIcon ? 'pl-8' : '',
    h,
  ].join(' ')
}

interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string
  hint?: string
  error?: string
}

/** Textarea — same anatomy as Input (label, hint, error). */
export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ label, hint, error, className = '', id, rows = 4, ...props }, ref) => {
    const auto = useId()
    const fieldId = id ?? auto
    return (
      <Field label={label} hint={hint} error={error} id={fieldId} required={props.required} className={className}>
        <textarea
          ref={ref}
          id={fieldId}
          rows={rows}
          className={
            controlClass({ invalid: Boolean(error) }).replace(/\bh-\d+\b/g, '') +
            ' min-h-[88px] py-1.5 leading-[var(--lh-body)] resize-y'
          }
          {...props}
        />
      </Field>
    )
  },
)
Textarea.displayName = 'Textarea'
