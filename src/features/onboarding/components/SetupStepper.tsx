import { motion } from 'framer-motion'
import { useTranslation } from 'react-i18next'
import { Check } from 'lucide-react'
import type { SetupStepKey } from '../../../lib/api/tenancy'
import { spring } from '../../../ui/motion'

export interface StepperItem {
  key: SetupStepKey
  done: boolean
}

/**
 * The seven setup steps as a vertical rail (a horizontal strip on small
 * screens). Done steps carry a leaf check, the open step an ink ring; the
 * highlight glides between steps.
 */
export default function SetupStepper({
  steps,
  current,
  onSelect,
}: {
  steps: StepperItem[]
  current: SetupStepKey
  onSelect: (key: SetupStepKey) => void
}) {
  const { t } = useTranslation()
  return (
    <nav aria-label={t('setup.stepsNav')} className="lg:sticky lg:top-4 lg:self-start">
      <ol className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1 lg:mx-0 lg:flex-col lg:gap-0 lg:overflow-visible lg:px-0">
        {steps.map((s, i) => {
          const active = s.key === current
          const last = i === steps.length - 1
          return (
            <li key={s.key} className="relative flex-shrink-0">
              {!last && (
                <span
                  aria-hidden
                  className={`absolute left-[23px] top-[38px] hidden h-[calc(100%-28px)] w-px lg:block ${s.done ? 'bg-[var(--text-primary)]' : 'bg-[var(--border-default)]'}`}
                />
              )}
              <button
                type="button"
                onClick={() => onSelect(s.key)}
                aria-current={active ? 'step' : undefined}
                className="relative flex w-full items-start gap-3 rounded-[var(--radius-md)] px-2.5 py-2.5 text-left transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand)]/40"
              >
                {active && (
                  <motion.span
                    layoutId="setup-step-active"
                    transition={spring.snappy}
                    aria-hidden
                    className="absolute inset-0 rounded-[var(--radius-md)] bg-[var(--bg-secondary)] ring-1 ring-[var(--border-subtle)]"
                  />
                )}
                <StepDot index={i} done={s.done} active={active} />
                <span className="relative min-w-0 pt-px">
                  <span
                    className={`block whitespace-nowrap text-small ${active ? 'font-semibold text-[var(--text-primary)]' : s.done ? 'text-[var(--text-secondary)]' : 'text-[var(--text-primary)]'}`}
                  >
                    {t(`setup.steps.${s.key}.title`)}
                  </span>
                  <span className="hidden text-caption text-[var(--text-tertiary)] lg:block">
                    {s.done ? t('setup.state.done') : active ? t('setup.stepper.current') : t('setup.state.todo')}
                  </span>
                </span>
              </button>
            </li>
          )
        })}
      </ol>
    </nav>
  )
}

function StepDot({ index, done, active }: { index: number; done: boolean; active: boolean }) {
  const base =
    'relative z-[1] flex h-[26px] w-[26px] flex-shrink-0 items-center justify-center rounded-full text-caption font-semibold tabular-nums'
  if (done) {
    return (
      <span aria-hidden className={`${base} bg-[var(--text-primary)] text-[var(--bg-primary)]`}>
        <Check className="h-3.5 w-3.5" strokeWidth={3} />
      </span>
    )
  }
  return (
    <span
      aria-hidden
      className={`${base} bg-[var(--bg-primary)] ${active ? 'text-[var(--text-primary)] ring-2 ring-[var(--text-primary)]' : 'text-[var(--text-tertiary)] ring-1 ring-[var(--border-strong)]'}`}
    >
      {index + 1}
    </span>
  )
}
