import { useTranslation } from 'react-i18next'
import { Check } from 'lucide-react'

/** "1 Your details — 2 Verify e-mail" above the sign-up forms: plain text, the current step in ink. */
export default function SignupSteps({ step }: { step: 1 | 2 }) {
  const { t } = useTranslation()
  const steps = [t('auth.signup.steps.details'), t('auth.signup.steps.verify')]
  return (
    <ol
      className="flex items-center gap-2.5 text-caption"
      aria-label={t('auth.signup.steps.aria', { step, total: steps.length })}
    >
      {steps.map((label, i) => {
        const n = i + 1
        const done = n < step
        const current = n === step
        return (
          <li key={label} className="flex items-center gap-2.5" aria-current={current ? 'step' : undefined}>
            {i > 0 && <span aria-hidden className="h-px w-5 bg-[var(--border-strong)]" />}
            <span
              className={`inline-flex items-center gap-1.5 whitespace-nowrap ${current ? 'font-medium text-[var(--text-primary)]' : 'text-[var(--text-tertiary)]'}`}
            >
              <span aria-hidden className="inline-flex w-3 justify-center tabular-nums">
                {done ? <Check className="h-3 w-3" /> : n}
              </span>
              {label}
            </span>
          </li>
        )
      })}
    </ol>
  )
}
