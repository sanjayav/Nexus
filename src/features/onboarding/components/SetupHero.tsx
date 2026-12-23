import { motion } from 'framer-motion'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { ArrowRight, Compass, Rocket } from 'lucide-react'
import { Button, ProgressRing, SealCheck } from '../../../ui'
import { spring } from '../../../ui/motion'
import { useFmt } from '../../../lib/fmt'
import type { SetupChecklistState, SetupStepKey } from '../../../lib/api/tenancy'

/**
 * The lead element of /setup: where the organisation stands and the one
 * thing to do next. Three moods — in progress (next step), ready (start
 * collection) and complete (a quiet celebration with the way onward).
 */
export default function SetupHero({
  state,
  current,
  onGo,
  onTour,
}: {
  state: SetupChecklistState
  current: SetupStepKey
  onGo: (key: SetupStepKey) => void
  onTour: () => void
}) {
  const { t } = useTranslation()
  const f = useFmt()
  const navigate = useNavigate()
  const next = state.steps.find((s) => !s.done) ?? null
  const progress = (
    <span data-testid="setup-progress" className="text-caption tabular-nums text-[var(--text-tertiary)]">
      {t('setup.progress', { completed: state.completed, total: state.total })}
    </span>
  )

  if (state.kickoffAt) {
    return (
      <section
        data-testid="setup-complete"
        aria-labelledby="setup-hero-title"
        className="flex flex-col gap-5 border-y border-[var(--border-default)] py-5 sm:flex-row sm:items-center"
      >
        <motion.span
          initial={{ scale: 0.9, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={spring.pop}
          className="flex-shrink-0"
        >
          <SealCheck size={40} tone="ink" ripple />
        </motion.span>
        <div className="min-w-0 flex-1">
          {/* Kick-off can happen before every optional step is ticked: say so instead of "complete · 6 of 7". */}
          <p className="flex flex-wrap items-center gap-x-2 text-caption text-[var(--text-tertiary)]">
            {t(state.completed >= state.total ? 'setup.hero.doneKicker' : 'setup.hero.startedKicker')}{' '}
            <span aria-hidden>·</span> {progress}
          </p>
          <h2 id="setup-hero-title" className="type-h2 mt-1 text-[var(--text-primary)]">
            {t('setup.kickoff.done', { year: state.kickoffYear ?? state.year })}
          </h2>
          <p className="mt-1 max-w-[60ch] text-small text-[var(--text-secondary)]">
            {state.notified != null
              ? t('setup.kickoff.doneBody', { count: state.notified })
              : t('setup.kickoff.doneOn', { date: f.date(state.kickoffAt) })}
          </p>
        </div>
        <div className="flex flex-shrink-0 flex-wrap gap-2">
          <Button variant="secondary" onClick={() => navigate('/admin/assignments')}>
            {t('setup.hero.openAssignments')}
          </Button>
          <Button
            onClick={() => navigate('/')}
            icon={<ArrowRight className="h-4 w-4" aria-hidden />}
            iconPosition="right"
          >
            {t('setup.kickoff.goHome')}
          </Button>
        </div>
      </section>
    )
  }

  const ready = state.readyForKickoff
  const target: SetupStepKey = ready ? 'kickoff' : (next?.key ?? 'kickoff')
  const left = state.total - state.completed
  return (
    <section
      aria-labelledby="setup-hero-title"
      className="flex flex-col gap-5 border-y border-[var(--border-default)] py-5 sm:flex-row sm:items-center"
    >
      <ProgressRing
        value={state.completed}
        max={state.total}
        thickness={6}
        label={t('setup.hero.progressAria', { completed: state.completed, total: state.total })}
      >
        <span className="type-figure text-small font-semibold tabular-nums text-[var(--text-primary)]">
          {state.completed}/{state.total}
        </span>
      </ProgressRing>
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-2 text-caption text-[var(--text-tertiary)]">
          <span className="font-medium text-[var(--text-primary)]">
            {ready ? t('setup.hero.readyTitle') : t('setup.hero.nextStep', { step: t(`setup.steps.${target}.title`) })}
          </span>
          <span aria-hidden>·</span>
          {progress}
        </p>
        <h2 id="setup-hero-title" className="type-h2 mt-1 text-[var(--text-primary)]">
          {ready ? t('setup.steps.kickoff.title') : t('setup.hero.title', { count: left })}
        </h2>
        <p className="mt-1 max-w-[62ch] text-small text-[var(--text-secondary)]">
          {ready ? t('setup.hero.readyBody') : t('setup.hero.body')}
        </p>
      </div>
      <div className="flex flex-shrink-0 flex-wrap gap-2">
        <Button variant="ghost" onClick={onTour} icon={<Compass className="h-4 w-4" aria-hidden />}>
          {t('setup.hero.tour')}
        </Button>
        {current !== target && (
          <Button
            onClick={() => onGo(target)}
            icon={ready ? <Rocket className="h-4 w-4" aria-hidden /> : <ArrowRight className="h-4 w-4" aria-hidden />}
            iconPosition={ready ? 'left' : 'right'}
          >
            {ready ? t('setup.hero.review') : t('setup.hero.continue')}
          </Button>
        )}
      </div>
    </section>
  )
}
