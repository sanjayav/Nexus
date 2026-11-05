import { InputHTMLAttributes, forwardRef, useId } from 'react'

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string
  error?: string
  hint?: string
  icon?: React.ReactNode
}

const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ label, error, hint, icon, className = '', id, ...props }, ref) => {
    const auto = useId()
    const inputId = id ?? auto
    const msgId = `${inputId}-msg`
    return (
      <div className={className}>
        {label && (
          <label htmlFor={inputId} className="block text-[length:var(--text-sm)] font-medium text-[var(--text-primary)] mb-1.5">
            {label}
          </label>
        )}
        <div className="relative">
          {icon && (
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-tertiary)]">
              {icon}
            </span>
          )}
          <input
            ref={ref}
            id={inputId}
            aria-invalid={error ? true : props['aria-invalid']}
            aria-describedby={error || hint ? msgId : props['aria-describedby']}
            className={`
              w-full h-10 px-3 text-[length:var(--text-base)] text-[var(--text-primary)]
              bg-[var(--bg-primary)] border rounded-[var(--radius-md)]
              placeholder:text-[var(--text-tertiary)]
              transition-colors duration-micro
              focus:outline-none focus:ring-2 focus:ring-[var(--accent-teal)] focus:ring-offset-1
              ${icon ? 'pl-10' : ''}
              ${error
                ? 'border-[var(--accent-red)] focus:ring-[var(--accent-red)]'
                : 'border-[var(--border-default)] hover:border-[var(--border-strong)]'
              }
            `}
            {...props}
          />
        </div>
        {error && (
          <p id={msgId} className="mt-1 text-[length:var(--text-xs)] text-[var(--accent-red)]">{error}</p>
        )}
        {hint && !error && (
          <p id={msgId} className="mt-1 text-[length:var(--text-xs)] text-[var(--text-tertiary)]">{hint}</p>
        )}
      </div>
    )
  }
)

Input.displayName = 'Input'
export default Input
