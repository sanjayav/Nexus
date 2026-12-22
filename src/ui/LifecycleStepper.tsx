import { Fragment, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { motion, useReducedMotion } from 'framer-motion'
import { Check, Lock } from 'lucide-react'
import { ease } from './motion'

export interface LifecycleStep {
  id: string
  label: string
  /** `track` + `lg` only: a quiet second line under the label (e.g. the date it was reached). */
  caption?: ReactNode
}

export interface LifecycleStepperProps {
  steps: LifecycleStep[]
  /** Index of the stage the record is in. */
  current: number
  /** The last stage is finished too (e.g. "published") — every stage up to `current` reads as done. */
  complete?: boolean
  /**
   * `track` — nodes on one rail whose leaf fill runs up to the current stage
   * (drawn once on mount); labels under the nodes at `lg`.
   * `inline` — a single row of nodes and labels joined by hairlines.
   */
  variant?: 'track' | 'inline'
  /** `track`: `sm` (rows: nodes only, names for screen readers) or `lg` (lead: labels + captions). */
  size?: 'sm' | 'lg'
  /** `inline`: dots only; only the current stage's name shows. */
  compact?: boolean
  /** `inline`: a step id drawn with a dashed connector and a lock before it (a freeze point). */
  lockBefore?: string
  /** Tooltip / name of that lock ("From here on the content is frozen"). */
  lockLabel?: string
  'aria-label': string
  className?: string
}

type State = 'done' | 'current' | 'next'

/**
 * LifecycleStepper — where a record sits in a fixed lifecycle (reporting
 * period, report sign-off). An ordered list with `aria-current="step"`;
 * every stage carries its state for screen readers (done / current / not yet).
 */
export default function LifecycleStepper(props: LifecycleStepperProps) {
  const { steps, current, complete = false } = props
  const stateOf = (i: number): State =>
    i < current || (complete && i === current) ? 'done' : i === current ? 'current' : 'next'
  return props.variant === 'inline' ? (
    <Inline {...props} stateOf={stateOf} />
  ) : (
    <Track {...props} steps={steps} stateOf={stateOf} />
  )
}

function useStateText() {
  const { t } = useTranslation()
  return (s: State) =>
    s === 'done' ? t('ui.stepper.done') : s === 'current' ? t('ui.stepper.current') : t('ui.stepper.upcoming')
}

function Track({
  steps,
  current,
  complete = false,
  size = 'sm',
  'aria-label': ariaLabel,
  className = '',
  stateOf,
}: LifecycleStepperProps & { stateOf: (i: number) => State }) {
  const reduce = useReducedMotion()
  const stateText = useStateText()
  const lg = size === 'lg'
  const node = lg ? 20 : 14
  const half = 100 / steps.length / 2
  const fill = steps.length > 1 ? Math.min(1, (complete ? steps.length - 1 : current) / (steps.length - 1)) : 1
  return (
    <div className={`relative ${className}`}>
      <div
        aria-hidden
        className="absolute h-0.5 rounded-full bg-[var(--border-default)]"
        style={{ left: `${half}%`, right: `${half}%`, top: node / 2 - 1 }}
      >
        <motion.span
          className="absolute inset-0 rounded-full bg-[var(--color-signal)]"
          style={{ transformOrigin: '0% 50%' }}
          initial={reduce ? false : { scaleX: 0 }}
          animate={{ scaleX: fill }}
          transition={{ duration: 0.6, ease: ease.out, delay: 0.1 }}
        />
      </div>
      <ol
        className="relative grid"
        style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}
        aria-label={ariaLabel}
      >
        {steps.map((s, i) => {
          const state = stateOf(i)
          return (
            <li
              key={s.id}
              className="flex min-w-0 flex-col items-center text-center"
              aria-current={state === 'current' ? 'step' : undefined}
            >
              <span
                aria-hidden
                style={{ width: node, height: node }}
                className={`relative inline-flex flex-shrink-0 items-center justify-center rounded-full border bg-[var(--bg-primary)] ${
                  state === 'done'
                    ? 'border-[var(--color-signal)] !bg-[var(--color-signal)] text-[var(--btn-brand-fg)]'
                    : state === 'current'
                      ? 'border-[var(--color-signal)] shadow-[0_0_0_4px_var(--color-brand-soft)]'
                      : 'border-[var(--border-strong)]'
                }`}
              >
                {state === 'done' && <Check className={lg ? 'h-3 w-3' : 'h-2.5 w-2.5'} strokeWidth={3} />}
                {state === 'current' && (
                  <span className={`rounded-full bg-[var(--color-signal)] ${lg ? 'h-2 w-2' : 'h-1.5 w-1.5'}`} />
                )}
              </span>
              {lg ? (
                <>
                  <span
                    className={`mt-2.5 max-w-full truncate px-1 text-small ${
                      state === 'current'
                        ? 'font-semibold text-[var(--text-primary)]'
                        : state === 'done'
                          ? 'text-[var(--text-secondary)]'
                          : 'text-[var(--text-tertiary)]'
                    }`}
                  >
                    {s.label}
                    <span className="sr-only">{` — ${stateText(state)}`}</span>
                  </span>
                  <span className="mt-0.5 max-w-full truncate px-1 text-caption tabular-nums text-[var(--text-tertiary)]">
                    {s.caption && state !== 'next' ? s.caption : '\u00a0'}
                  </span>
                </>
              ) : (
                <span className="sr-only">{`${s.label} — ${stateText(state)}`}</span>
              )}
            </li>
          )
        })}
      </ol>
    </div>
  )
}

function Inline({
  steps,
  current,
  compact = false,
  lockBefore,
  lockLabel,
  'aria-label': ariaLabel,
  className = '',
  stateOf,
}: LifecycleStepperProps & { stateOf: (i: number) => State }) {
  const stateText = useStateText()
  return (
    <ol aria-label={ariaLabel} className={`flex min-w-0 items-center ${className}`}>
      {steps.map((s, i) => {
        const state = stateOf(i)
        const lock = s.id === lockBefore
        const reached = i <= current
        return (
          <Fragment key={s.id}>
            {i > 0 && (
              <li
                aria-hidden
                className={`relative flex flex-1 items-center ${compact ? 'mx-1 min-w-3' : 'mx-2 min-w-4 sm:mx-3'}`}
              >
                <span
                  className={`h-px w-full ${
                    lock
                      ? `border-t border-dashed bg-transparent ${reached ? 'border-[var(--text-secondary)]' : 'border-[var(--border-strong)]'}`
                      : reached
                        ? 'bg-[var(--text-secondary)]'
                        : 'bg-[var(--border-default)]'
                  }`}
                />
                {lock && !compact && (
                  <span
                    className="absolute left-1/2 top-1/2 inline-flex h-4 w-4 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-[var(--bg-primary)] text-[var(--text-tertiary)]"
                    title={lockLabel}
                  >
                    <Lock className="h-2.5 w-2.5" />
                  </span>
                )}
              </li>
            )}
            <li
              className="flex flex-shrink-0 items-center gap-2"
              aria-current={state === 'current' ? 'step' : undefined}
            >
              <span
                className={[
                  'inline-flex flex-shrink-0 items-center justify-center rounded-full',
                  compact ? 'h-2 w-2' : 'h-5 w-5',
                  state === 'done' ? 'bg-[var(--text-primary)] text-[var(--bg-primary)]' : '',
                  state === 'current'
                    ? compact
                      ? 'bg-[var(--color-signal)] ring-2 ring-[var(--color-brand-soft)]'
                      : 'border-2 border-[var(--color-signal)] bg-[var(--bg-primary)]'
                    : '',
                  state === 'next'
                    ? compact
                      ? 'bg-[var(--border-strong)]'
                      : 'border border-[var(--border-strong)] bg-[var(--bg-primary)]'
                    : '',
                ].join(' ')}
              >
                {!compact && state === 'done' && <Check className="h-3 w-3" strokeWidth={3} aria-hidden />}
                {!compact && state === 'current' && (
                  <span className="h-1.5 w-1.5 rounded-full bg-[var(--color-signal)]" aria-hidden />
                )}
              </span>
              <span
                className={[
                  'whitespace-nowrap text-small',
                  i !== current ? (compact ? 'sr-only' : 'max-md:sr-only') : '',
                  i === current
                    ? 'font-medium text-[var(--text-primary)]'
                    : state === 'done'
                      ? 'text-[var(--text-secondary)]'
                      : 'text-[var(--text-tertiary)]',
                ].join(' ')}
              >
                {s.label}
                <span className="sr-only">{` · ${stateText(state)}`}</span>
              </span>
            </li>
          </Fragment>
        )
      })}
    </ol>
  )
}
