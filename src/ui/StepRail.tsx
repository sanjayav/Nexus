import type { ReactNode } from 'react'
import { motion } from 'framer-motion'
import { useTranslation } from 'react-i18next'
import { Check } from 'lucide-react'
import { dur, ease } from './motion'

/** "3 of 7 steps done" with a thin leaf meter — the head of a multi-step sheet. */
export function StepProgress({ steps, className = 'mb-6' }: { steps: boolean[]; className?: string }) {
  const { t } = useTranslation()
  const done = steps.filter(Boolean).length
  const total = Math.max(1, steps.length)
  return (
    <div className={className}>
      <div className="text-caption text-[var(--text-tertiary)]">
        {t('ui.steps.progress', { done, total: steps.length })}
      </div>
      <div
        className="mt-1.5 h-1 overflow-hidden rounded-full bg-[var(--bg-tertiary)]"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={steps.length}
        aria-valuenow={done}
        aria-label={t('ui.steps.progress', { done, total: steps.length })}
      >
        <motion.div
          className="h-full origin-left rounded-full bg-[var(--color-signal)]"
          initial={false}
          animate={{ transform: `scaleX(${done / total})` }}
          transition={{ duration: dur.base, ease: ease.out }}
        />
      </div>
    </div>
  )
}

/**
 * RailStep — a numbered step on a vertical rail (multi-step sheets and
 * forms); the number turns into a check when done, later steps can be
 * disabled until earlier ones are filled.
 */
export function RailStep({
  num,
  title,
  disabled,
  done,
  last,
  children,
}: {
  num: number
  title: string
  disabled?: boolean
  done?: boolean
  last?: boolean
  children: ReactNode
}) {
  return (
    <section
      className={`relative pl-9 ${last ? '' : 'pb-6'} ${disabled ? 'pointer-events-none opacity-50' : ''}`}
      aria-disabled={disabled || undefined}
    >
      {!last && <span aria-hidden className="absolute bottom-1 left-[11px] top-7 w-px bg-[var(--border-default)]" />}
      <span
        aria-hidden
        className={`absolute left-0 top-0 flex h-6 w-6 items-center justify-center rounded-full text-caption font-semibold transition-colors duration-micro ${
          done
            ? 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)]'
            : 'border border-[var(--border-strong)] bg-[var(--bg-primary)] text-[var(--text-secondary)]'
        }`}
      >
        {done ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : num}
      </span>
      <h3 className="mb-2.5 pt-0.5 text-small font-medium text-[var(--text-primary)]">{title}</h3>
      {children}
    </section>
  )
}
