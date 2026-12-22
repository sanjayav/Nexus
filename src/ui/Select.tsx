import { SelectHTMLAttributes, forwardRef, useId } from 'react'
import { ChevronDown } from 'lucide-react'
import { controlClass } from './Field'

interface Option {
  value: string
  label: string
}

interface SelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'children' | 'size'> {
  label?: string
  options: Option[]
  placeholder?: string
  error?: string
  hint?: string
  size?: 'sm' | 'md' | 'lg'
}

/** Select — native <select> (accessible, mobile-friendly) in the control style. */
const Select = forwardRef<HTMLSelectElement, SelectProps>(
  ({ label, options, placeholder, error, hint, className = '', id, size = 'md', ...props }, ref) => {
    const auto = useId()
    const selectId = id ?? auto
    const msgId = `${selectId}-msg`
    return (
      <div className={className}>
        {label && (
          <label htmlFor={selectId} className="mb-1.5 block text-small font-medium text-[var(--text-secondary)]">
            {label}
          </label>
        )}
        <div className="relative">
          <select
            ref={ref}
            id={selectId}
            aria-invalid={error ? true : props['aria-invalid']}
            aria-describedby={error || hint ? msgId : props['aria-describedby']}
            className={`${controlClass({ size, invalid: Boolean(error) })} appearance-none cursor-pointer pr-8`}
            {...props}
          >
            {placeholder && (
              <option value="" disabled>
                {placeholder}
              </option>
            )}
            {options.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
          <ChevronDown
            className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-tertiary)]"
            aria-hidden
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

Select.displayName = 'Select'
export default Select
