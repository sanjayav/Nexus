import { useTranslation } from 'react-i18next'
import { ChevronLeft, ChevronRight, Pause, Play, RotateCcw, SlidersHorizontal } from 'lucide-react'
import { Button } from '../../ui'
import { SPEEDS, STAGE_KEYS, lastBeat, type RunAction, type RunState } from './run'

/**
 * Transport for the run. Playing: pause, skip the stage, change speed.
 * Stepping (paused, or reduced motion): Back and Next move between finished
 * stages, and Next on the last stage finishes the run. Replay and "Change
 * setup" are always there.
 */
export default function RunControls({ state, dispatch }: { state: RunState; dispatch: (action: RunAction) => void }) {
  const { t } = useTranslation()
  const done = state.status === 'done'
  const atEnd = state.stage === STAGE_KEYS.length - 1 && state.beat === lastBeat(state.stage)
  const nextSpeed = SPEEDS[(SPEEDS.indexOf(state.speed) + 1) % SPEEDS.length] ?? 1
  const nextLabel = state.playing
    ? t('future.run.controls.skip')
    : atEnd
      ? t('future.run.controls.finish')
      : t('future.run.controls.next')

  return (
    <div
      role="toolbar"
      aria-label={t('future.run.controls.label')}
      className="sticky bottom-0 z-10 -mx-2 mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 bg-[var(--bg-panel)] px-2 py-3"
    >
      <div className="flex items-center gap-2">
        {!done && (
          <>
            <Button
              variant="secondary"
              size="lg"
              data-testid="future-back"
              disabled={state.stage === 0 && !state.playing && state.beat === lastBeat(0)}
              onClick={() => dispatch({ type: 'back' })}
              icon={<ChevronLeft className="h-4 w-4" aria-hidden />}
            >
              <span className="sr-only sm:not-sr-only">{t('future.run.controls.back')}</span>
            </Button>
            {!state.reduced && (
              <Button
                variant="secondary"
                size="lg"
                data-testid="future-playpause"
                onClick={() => dispatch({ type: state.playing ? 'pause' : 'resume' })}
                icon={
                  state.playing ? <Pause className="h-4 w-4" aria-hidden /> : <Play className="h-4 w-4" aria-hidden />
                }
                className="min-w-[96px]"
              >
                {state.playing ? t('future.run.controls.pause') : t('future.run.controls.resume')}
              </Button>
            )}
            <Button
              variant={state.playing ? 'secondary' : 'primary'}
              size="lg"
              data-testid="future-next"
              onClick={() => dispatch({ type: 'next' })}
              icon={<ChevronRight className="h-4 w-4" aria-hidden />}
              iconPosition="right"
            >
              {nextLabel}
            </Button>
          </>
        )}
      </div>

      <div className="flex items-center gap-1">
        {!state.reduced && !done && (
          <Button
            variant="ghost"
            size="lg"
            data-testid="future-speed"
            aria-label={t('future.run.controls.speedAria', { speed: state.speed })}
            onClick={() => dispatch({ type: 'speed', speed: nextSpeed })}
            className="min-w-[52px] tabular-nums"
          >
            {t('future.run.controls.speedValue', { speed: state.speed })}
          </Button>
        )}
        <Button
          variant="ghost"
          size="lg"
          data-testid="future-replay"
          onClick={() => dispatch({ type: 'replay' })}
          icon={<RotateCcw className="h-4 w-4" aria-hidden />}
        >
          <span className="sr-only sm:not-sr-only">{t('future.run.controls.replay')}</span>
        </Button>
        <Button
          variant="ghost"
          size="lg"
          data-testid="future-exit"
          onClick={() => dispatch({ type: 'exit' })}
          icon={<SlidersHorizontal className="h-4 w-4" aria-hidden />}
        >
          <span className="sr-only sm:not-sr-only">{t('future.run.controls.exit')}</span>
        </Button>
      </div>
    </div>
  )
}
