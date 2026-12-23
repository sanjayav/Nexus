import { useEffect, useMemo, useRef, type ComponentType } from 'react'
import { useTranslation } from 'react-i18next'
import { motion } from 'framer-motion'
import { runTotals, type RunConfig } from './mock'
import { STAGE_KEYS, lastBeat, stageKey, stageProgress, type RunAction, type RunState, type StageKey } from './run'
import { EASE, StageContext, type StageContextValue } from './stage'
import { BetaNote, BetaPill } from './chrome'
import { STAGE_ICONS } from './stageIcons'
import StageRail from './StageRail'
import RunControls from './RunControls'
import Closing from './Closing'
import PlanStage from './stages/PlanStage'
import CollectStage from './stages/CollectStage'
import ReviewStage from './stages/ReviewStage'
import WriteStage from './stages/WriteStage'
import SignStage from './stages/SignStage'
import PublishStage from './stages/PublishStage'

const STAGE_VIEWS: Record<StageKey, ComponentType> = {
  plan: PlanStage,
  collect: CollectStage,
  review: ReviewStage,
  write: WriteStage,
  sign: SignStage,
  publish: PublishStage,
}

/**
 * The run: the stage rail on one side, the canvas the agent works on beside
 * it, the controls under the canvas and, once the report is published, the
 * ways into the real product. Stacks to one column below lg.
 */
export default function RunView({
  state,
  dispatch,
  config,
}: {
  state: RunState
  dispatch: (action: RunAction) => void
  config: RunConfig
}) {
  const { t } = useTranslation()
  const key = stageKey(state)
  const Stage = STAGE_VIEWS[key]
  const Icon = STAGE_ICONS[key]
  const totals = useMemo(() => runTotals(config.frameworks), [config.frameworks])
  const done = state.status === 'done'
  const stageName = t(`future.stages.${key}.name`)

  const settled = !state.playing && state.beat === lastBeat(state.stage)
  const ctx = useMemo<StageContextValue>(
    () => ({
      beat: state.beat,
      playing: state.playing,
      instant: state.reduced,
      settled,
      speed: state.speed,
      config,
      totals,
    }),
    [state.beat, state.playing, state.reduced, settled, state.speed, config, totals],
  )

  // Keyboard and screen-reader users land on the run's title when it starts.
  const title = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    title.current?.focus({ preventScroll: true })
  }, [])

  // While playing, keep what the agent has just revealed on screen (long canvases on a phone).
  const canvas = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!state.playing) return
    const target =
      state.beat === 0
        ? canvas.current?.closest<HTMLElement>('section')
        : canvas.current?.querySelector<HTMLElement>(`[data-beat="${state.beat}"]`)
    if (target && typeof target.scrollIntoView === 'function')
      target.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [state.playing, state.stage, state.beat])

  const beats = t(`future.stages.${key}.beats`, { returnObjects: true }) as string[]
  const caption = beats[state.beat] ?? ''
  const announcement = done
    ? t('future.run.announceDone')
    : t('future.run.announce', {
        n: state.stage + 1,
        total: STAGE_KEYS.length,
        name: stageName,
        summary: t(`future.stages.${key}.summary`),
      })

  return (
    <section aria-label={t('future.run.region')} data-testid="future-run" data-stage={key} data-beat={state.beat}>
      <header>
        <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-1">
          <p className="flex items-center gap-2 text-small font-medium text-[var(--text-secondary)]">
            {t('future.name')}
            <BetaPill />
          </p>
          <BetaNote />
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
          <h1
            ref={title}
            tabIndex={-1}
            className="font-display text-h2 text-[var(--text-primary)] focus:outline-none"
            style={{ textWrap: 'balance' }}
          >
            {t('future.mock.org')}
            <span className="text-[var(--text-tertiary)]"> · </span>
            {t('future.run.title', { year: config.year })}
          </h1>
          <ul className="flex flex-wrap gap-1.5" aria-label={t('future.landing.setup')}>
            {config.frameworks.map((id) => (
              <li key={id} className="chip">
                {t(`future.frameworks.${id}.code`)}
              </li>
            ))}
            <li className="chip">{t(`future.languages.${config.language}`)}</li>
          </ul>
        </div>
      </header>

      <p role="status" aria-live="polite" className="sr-only" data-testid="future-announcer">
        {announcement}
      </p>

      <div className="mt-5 grid items-start gap-x-8 gap-y-4 lg:grid-cols-[232px_minmax(0,1fr)]">
        <StageRail state={state} onJump={(stage) => dispatch({ type: 'jump', stage })} />

        <div className="min-w-0">
          <div
            ref={canvas}
            data-testid="future-canvas"
            className="fr-canvas relative scroll-mt-4 overflow-hidden rounded-float border border-[var(--border-default)] bg-[var(--bg-primary)]"
          >
            <div aria-hidden className="fr-ground pointer-events-none absolute inset-x-0 top-0 h-40" />

            <div className="relative flex min-h-[52px] flex-wrap items-center justify-between gap-x-6 gap-y-1 px-5 py-3 sm:px-6">
              <div className="flex items-center gap-2.5">
                <span
                  aria-hidden
                  className="flex h-6 w-6 items-center justify-center rounded-control bg-[var(--color-accent-tint)] text-[var(--color-accent)]"
                >
                  <Icon className="h-3.5 w-3.5" strokeWidth={1.5} />
                </span>
                <h2 className="text-body font-semibold text-[var(--text-primary)]">{stageName}</h2>
                <span className="text-caption tabular-nums text-[var(--text-tertiary)]">
                  {t('future.run.stageOf', { n: state.stage + 1, total: STAGE_KEYS.length })}
                </span>
              </div>
              <p
                data-testid="future-caption"
                className="flex min-w-0 items-center gap-2 text-small text-[var(--text-secondary)]"
              >
                <span
                  aria-hidden
                  data-paused={!state.playing}
                  className={`h-1.5 w-1.5 flex-shrink-0 rounded-full ${
                    state.playing ? 'fr-live bg-[var(--color-accent)]' : 'bg-[var(--border-strong)]'
                  }`}
                />
                <motion.span
                  key={`${key}-${state.beat}`}
                  initial={state.reduced ? false : { opacity: 0, transform: 'translateY(4px)' }}
                  animate={{ opacity: 1, transform: 'translateY(0px)' }}
                  transition={{ duration: 0.2, ease: EASE }}
                  className="truncate"
                >
                  {caption}
                </motion.span>
              </p>
            </div>

            {/* Progress through the stage: a hairline that fills as beats land. */}
            <div aria-hidden className="relative h-px bg-[var(--border-default)]">
              <motion.div
                className="absolute inset-0 origin-left bg-[var(--color-accent)]"
                initial={false}
                animate={{ transform: `scaleX(${stageProgress(state)})` }}
                transition={state.reduced ? { duration: 0 } : { duration: 0.5, ease: EASE }}
              />
            </div>

            {/* What this stage is worth to the client, said once, before the detail. */}
            <div className="relative flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-[var(--border-subtle)] px-5 py-2.5 sm:px-6">
              <span className="text-caption font-medium text-[var(--text-primary)]">{t('future.run.why')}</span>
              <span className="min-w-0 flex-1 basis-[280px] text-small text-[var(--text-secondary)]">
                {t(`future.stages.${key}.why`)}
              </span>
            </div>

            <StageContext.Provider value={ctx}>
              <motion.div
                key={key}
                data-stage-view={key}
                initial={state.reduced ? false : { opacity: 0, transform: 'translateY(8px)' }}
                animate={{ opacity: 1, transform: 'translateY(0px)' }}
                transition={{ duration: 0.3, ease: EASE }}
                className={`relative px-5 sm:px-6 ${key === 'publish' ? 'pb-3 pt-4' : 'py-6 lg:min-h-[468px]'}`}
              >
                <Stage />
              </motion.div>
            </StageContext.Provider>

            {done && <Closing instant={state.reduced} />}
          </div>

          <RunControls state={state} dispatch={dispatch} />
          {state.reduced && !done && (
            <p className="mt-3 text-caption text-[var(--text-tertiary)]">{t('future.run.reduced')}</p>
          )}
        </div>
      </div>
    </section>
  )
}
