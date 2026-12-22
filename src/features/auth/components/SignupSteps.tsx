import { useTranslation } from 'react-i18next'
import { motion } from 'framer-motion'
import { Check } from 'lucide-react'
import { spring } from '../../../ui/motion'

/** "1 Your details — 2 Verify e-mail" above the sign-up forms; the active pill slides between steps. */
export default function SignupSteps({ step }: { step: 1 | 2 }) {
  const { t } = useTranslation()
  const steps = [t('auth.signup.steps.details'), t('auth.signup.steps.verify')]
  return (
    <ol
      className="flex items-center gap-2 text-caption"
      aria-label={t('auth.signup.steps.aria', { step, total: steps.length })}
    >
      {steps.map((label, i) => {
        const n = i + 1
        const done = n < step
        const current = n === step
        return (
          <li key={label} className="flex items-center gap-2" aria-current={current ? 'step' : undefined}>
            {i > 0 && (
              <span
                aria-hidden
                className={`h-px w-6 ${done || current ? 'bg-[var(--border-strong)]' : 'bg-[var(--border-default)]'}`}
              />
            )}
            <span className="relative inline-flex h-7 items-center gap-1.5 rounded-full px-2.5">
              {current && (
                <motion.span
                  layoutId="signup-step-pill"
                  transition={spring.snappy}
                  aria-hidden
                  className="absolute inset-0 rounded-full border border-[var(--border-default)] bg-[var(--bg-primary)] shadow-[var(--shadow-card)]"
                />
              )}
              <span
                aria-hidden
                className={`relative inline-flex h-4 w-4 items-center justify-center rounded-full text-[10px] font-semibold tabular-nums ${done ? 'bg-[var(--color-signal)] text-white' : current ? 'bg-[var(--text-primary)] text-[var(--bg-primary)]' : 'bg-[var(--bg-tertiary)] text-[var(--text-tertiary)]'}`}
              >
                {done ? <Check className="h-2.5 w-2.5" /> : n}
              </span>
              <span
                className={`relative whitespace-nowrap ${current ? 'font-medium text-[var(--text-primary)]' : 'text-[var(--text-tertiary)]'}`}
              >
                {label}
              </span>
            </span>
          </li>
        )
      })}
    </ol>
  )
}
