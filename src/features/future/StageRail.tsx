import { useTranslation } from 'react-i18next'
import { motion } from 'framer-motion'
import { Check } from 'lucide-react'
import { STAGE_KEYS, stageProgress, stageStatus, type RunState } from './run'
import { EASE } from './stage'
import { STAGE_ICONS } from './stageIcons'

/**
 * The six stages of the cycle: a vertical timeline beside the canvas on lg+,
 * a row of six above it below. Every stage is a button that jumps the run to
 * it; the line between two marks fills as the stage above completes.
 */
export default function StageRail({ state, onJump }: { state: RunState; onJump: (stage: number) => void }) {
  const { t } = useTranslation()
  return (
    <nav aria-label={t('future.run.rail')} className="min-w-0 lg:sticky lg:top-0">
      <ol className="nx-scroll-quiet -mx-1 flex gap-1 overflow-x-auto px-1 pb-1 lg:mx-0 lg:block lg:overflow-visible lg:p-0">
        {STAGE_KEYS.map((key, i) => {
          const status = stageStatus(state, i)
          const current = status === 'current'
          const Icon = STAGE_ICONS[key]
          const name = t(`future.stages.${key}.name`)
          const fill = status === 'done' ? 1 : current ? stageProgress(state) : 0
          return (
            <li key={key} className="relative flex-1 lg:pb-1.5 lg:last:pb-0">
              {i < STAGE_KEYS.length - 1 && (
                <span
                  aria-hidden
                  className="absolute bottom-[-2px] left-[21px] top-[38px] hidden w-px bg-[var(--border-default)] lg:block"
                >
                  <motion.span
                    className="absolute inset-0 origin-top bg-[var(--color-accent)]"
                    initial={false}
                    animate={{ transform: `scaleY(${fill})` }}
                    transition={state.reduced ? { duration: 0 } : { duration: 0.5, ease: EASE }}
                  />
                </span>
              )}
              <button
                type="button"
                onClick={() => onJump(i)}
                aria-current={current ? 'step' : undefined}
                aria-label={`${t('future.run.open', { name })} (${t(`future.run.status.${status}`)})`}
                data-stage={key}
                data-status={status}
                className={`group relative flex w-full min-w-[56px] flex-col items-center gap-1.5 rounded-control px-2 py-2 text-center transition-[background-color,transform] duration-micro ease-out active:scale-[0.98] motion-reduce:active:scale-100 lg:flex-row lg:items-start lg:gap-3 lg:text-left ${
                  current ? 'bg-[var(--bg-secondary)]' : 'hover:bg-[var(--bg-hover)]'
                }`}
              >
                <span
                  aria-hidden
                  className={`relative flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full border transition-colors duration-fast ease-out ${
                    status === 'done'
                      ? 'border-[var(--color-accent)] bg-[var(--color-accent)] text-[var(--bg-primary)]'
                      : current
                        ? 'border-[var(--color-accent)] bg-[var(--color-accent-tint)] text-[var(--color-accent)]'
                        : 'border-[var(--border-default)] bg-[var(--bg-primary)] text-[var(--text-tertiary)]'
                  }`}
                >
                  {status === 'done' ? (
                    <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
                  ) : (
                    <Icon className="h-3.5 w-3.5" strokeWidth={1.5} />
                  )}
                </span>
                <span className="min-w-0 lg:pt-[3px]">
                  <span
                    className={`block text-caption font-medium lg:text-small ${
                      status === 'upcoming' ? 'text-[var(--text-secondary)]' : 'text-[var(--text-primary)]'
                    }`}
                  >
                    {name}
                  </span>
                  <span className="mt-0.5 hidden text-caption text-[var(--text-tertiary)] lg:block">
                    {t(`future.stages.${key}.summary`)}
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
