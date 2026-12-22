import type { ReactNode } from 'react'
import { Check, Loader2 } from 'lucide-react'

export interface ChoiceCardProps {
  /** `radio` inside a role="radiogroup"; `checkbox` for independent toggles. */
  role: 'radio' | 'checkbox'
  checked: boolean
  onClick: () => void
  label: ReactNode
  /** One line of help under the label. */
  hint?: ReactNode
  /** 16 px lucide glyph before the label. */
  icon?: ReactNode
  /** Extra content under the hint (swatches, a preview). */
  children?: ReactNode
  disabled?: boolean
  /** Spinner in place of the check while the choice is being saved. */
  busy?: boolean
  className?: string
  'data-testid'?: string
}

/**
 * ChoiceCard — a selectable card (radio or toggle) with a label, an optional
 * icon and one line of help. Selected: ink ring + check. Lay several out in a
 * grid inside a radiogroup (aria-label on the group).
 */
export default function ChoiceCard({
  role,
  checked,
  onClick,
  label,
  hint,
  icon,
  children,
  disabled = false,
  busy = false,
  className = '',
  'data-testid': testId,
}: ChoiceCardProps) {
  return (
    <button
      type="button"
      role={role}
      aria-checked={checked}
      aria-busy={busy || undefined}
      disabled={disabled}
      onClick={onClick}
      data-testid={testId}
      className={[
        'pressable relative flex flex-col items-stretch rounded-[var(--radius-lg)] border bg-[var(--bg-primary)] p-3 text-left',
        'transition-[border-color,box-shadow,background-color] duration-micro disabled:cursor-not-allowed disabled:opacity-50',
        checked
          ? 'border-[var(--text-primary)] ring-1 ring-[var(--text-primary)]'
          : 'border-[var(--border-default)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)]',
        className,
      ].join(' ')}
    >
      <span className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-1.5">
          {icon && (
            <span
              aria-hidden
              className={`inline-flex flex-shrink-0 [&>svg]:h-4 [&>svg]:w-4 ${checked ? 'text-[var(--color-brand)]' : 'text-[var(--text-tertiary)]'}`}
            >
              {icon}
            </span>
          )}
          <span className="text-small font-medium text-[var(--text-primary)]">{label}</span>
        </span>
        {busy ? (
          <Loader2 className="h-4 w-4 flex-shrink-0 animate-spin text-[var(--text-tertiary)]" aria-hidden />
        ) : checked ? (
          <Check className="h-4 w-4 flex-shrink-0 text-[var(--color-brand)]" aria-hidden />
        ) : null}
      </span>
      {hint && <span className="mt-1 block text-caption text-[var(--text-secondary)]">{hint}</span>}
      {children}
    </button>
  )
}
