import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { AlertCircle, ArrowLeft, ArrowRight } from 'lucide-react'
import Button from '../ui/Button'

/**
 * One step of the setup checklist: heading, why it matters, the form, and a
 * footer whose disabled primary action always says why (inline, not a toast).
 */
export default function StepFrame({
  index,
  total,
  title,
  description,
  children,
  onBack,
  primary,
  blockedReason,
  error,
  aside,
}: {
  index: number
  total: number
  title: string
  description: string
  children: ReactNode
  onBack?: () => void
  primary?: { label: string; onClick: () => void; loading?: boolean; disabled?: boolean; testId?: string }
  blockedReason?: string | null
  error?: string | null
  aside?: ReactNode
}) {
  const { t } = useTranslation()
  return (
    <section aria-labelledby="setup-step-title" className="surface-paper flex flex-col">
      <header className="px-5 pt-5 sm:px-6 sm:pt-6">
        <p className="kicker">{t('setup.stepOf', { current: index + 1, total })}</p>
        <div className="mt-1 flex flex-wrap items-start justify-between gap-3">
          <h2 id="setup-step-title" className="type-h2 text-[var(--text-primary)]">
            {title}
          </h2>
          {aside}
        </div>
        <p className="mt-1.5 max-w-[68ch] text-small text-[var(--text-secondary)]">{description}</p>
      </header>
      <div className="flex-1 px-5 py-5 sm:px-6">{children}</div>
      {(primary || onBack) && (
        <footer className="sticky bottom-0 rounded-b-[var(--radius-xl)] border-t border-[var(--border-subtle)] bg-[var(--bg-primary)] px-5 py-3 sm:px-6">
          {(error || blockedReason) && (
            <p
              role={error ? 'alert' : 'status'}
              className={`mb-2 flex items-start gap-2 text-small ${error ? 'text-[var(--status-danger)]' : 'text-[var(--text-secondary)]'}`}
            >
              <AlertCircle className="mt-0.5 h-4 w-4 flex-shrink-0" aria-hidden />
              <span>{error ?? blockedReason}</span>
            </p>
          )}
          <div className="flex items-center justify-between gap-3">
            {onBack ? (
              <Button variant="ghost" onClick={onBack} icon={<ArrowLeft className="h-4 w-4" aria-hidden />}>
                {t('setup.actions.back')}
              </Button>
            ) : (
              <span />
            )}
            {primary && (
              <Button
                onClick={primary.onClick}
                loading={primary.loading}
                disabled={primary.disabled}
                data-testid={primary.testId}
                icon={<ArrowRight className="h-4 w-4" aria-hidden />}
                iconPosition="right"
              >
                {primary.label}
              </Button>
            )}
          </div>
        </footer>
      )}
    </section>
  )
}

/** Small radio-card group used for consolidation method, market, plan… */
export function ChoiceGroup<T extends string>({
  legend,
  value,
  options,
  onChange,
  name,
  columns = 3,
}: {
  legend: string
  value: T | null
  options: Array<{ value: T; label: string; hint?: string }>
  onChange: (v: T) => void
  name: string
  columns?: 1 | 2 | 3
}) {
  const cols = columns === 1 ? '' : columns === 2 ? 'sm:grid-cols-2' : 'sm:grid-cols-3'
  return (
    <fieldset>
      <legend className="mb-1.5 block text-[length:var(--text-sm)] font-medium text-[var(--text-primary)]">
        {legend}
      </legend>
      <div className={`grid grid-cols-1 gap-2 ${cols}`}>
        {options.map((o) => {
          const checked = value === o.value
          return (
            <label
              key={o.value}
              className={`flex cursor-pointer items-start gap-2.5 rounded-[var(--radius-md)] border px-3 py-2.5 transition-colors ${checked ? 'border-[var(--color-brand)] bg-[color-mix(in_srgb,var(--color-brand)_6%,transparent)]' : 'border-[var(--border-default)] hover:border-[var(--border-strong)]'}`}
            >
              <input
                type="radio"
                name={name}
                value={o.value}
                checked={checked}
                onChange={() => onChange(o.value)}
                className="mt-1 accent-[var(--color-brand)]"
              />
              <span className="min-w-0">
                <span className="block text-small font-medium text-[var(--text-primary)]">{o.label}</span>
                {o.hint && <span className="mt-0.5 block text-caption text-[var(--text-tertiary)]">{o.hint}</span>}
              </span>
            </label>
          )
        })}
      </div>
    </fieldset>
  )
}
