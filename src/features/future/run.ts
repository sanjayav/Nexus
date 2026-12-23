/**
 * The guided run behind "Report for me": a small, pure state machine.
 *
 * A run walks the product's cycle (Plan → Collect → Review → Write → Sign →
 * Publish). Each stage is a sequence of beats; a beat reveals one more piece
 * of the stage's canvas and is held for a set time before the next one.
 *
 * Two ways through it:
 *   · playing   the clock (useRun.ts) sends `tick` and beats follow one another;
 *   · stepping  paused, or under reduced motion: every stage is shown in its
 *               finished state and `next` / `back` / `jump` move between them.
 *
 * Nothing here touches the DOM, timers or the network, so every transition is
 * unit-tested (src/test/unit/future-run.test.ts).
 */
export const STAGE_KEYS = ['plan', 'collect', 'review', 'write', 'sign', 'publish'] as const
export type StageKey = (typeof STAGE_KEYS)[number]

/** How long each beat of a stage is held at 1× (ms). The last beat is the pause before the next stage. */
export const STAGE_BEATS: Record<StageKey, readonly number[]> = {
  plan: [1700, 1900, 2400, 2400, 1800],
  collect: [1900, 2800, 2200, 2400, 2400, 1800],
  review: [2200, 2200, 1900, 2000, 2200, 1600],
  write: [1500, 4200, 2000, 4200, 1800],
  sign: [1400, 1400, 1500, 2000, 2200, 1600],
  publish: [1800, 1900, 1900, 2000, 1900, 1700, 1500, 1900, 2400],
}

export const SPEEDS = [1, 2, 0.5] as const
export type Speed = (typeof SPEEDS)[number]

export type RunStatus = 'idle' | 'running' | 'done'

export interface RunState {
  status: RunStatus
  /** Index into STAGE_KEYS. */
  stage: number
  /** Index of the latest revealed beat of the stage. */
  beat: number
  /** The clock is advancing beats. Always false under reduced motion. */
  playing: boolean
  speed: Speed
  /** The visitor asked for reduced motion: no autoplay, stages appear finished. */
  reduced: boolean
}

export type RunAction =
  | { type: 'start'; reduced?: boolean }
  | { type: 'tick' }
  | { type: 'pause' }
  | { type: 'resume' }
  | { type: 'next' }
  | { type: 'back' }
  | { type: 'jump'; stage: number }
  | { type: 'replay' }
  | { type: 'speed'; speed: Speed }
  | { type: 'reducedMotion'; reduced: boolean }
  | { type: 'exit' }

export const INITIAL_RUN: RunState = { status: 'idle', stage: 0, beat: 0, playing: false, speed: 1, reduced: false }

const LAST_STAGE = STAGE_KEYS.length - 1

export function stageKey(state: Pick<RunState, 'stage'>): StageKey {
  return STAGE_KEYS[state.stage] ?? 'plan'
}

/** Index of the final beat of a stage. */
export function lastBeat(stage: number): number {
  return STAGE_BEATS[STAGE_KEYS[stage] ?? 'plan'].length - 1
}

/** How long the current beat is held, at the current speed (ms). */
export function beatDuration(state: RunState): number {
  const ms = STAGE_BEATS[stageKey(state)][state.beat] ?? 0
  return Math.round(ms / state.speed)
}

/** Share of the current stage already revealed, 0–1. */
export function stageProgress(state: RunState): number {
  if (state.status === 'idle') return 0
  return (state.beat + 1) / (lastBeat(state.stage) + 1)
}

/** Where a stage stands for the rail. */
export function stageStatus(state: RunState, stage: number): 'done' | 'current' | 'upcoming' {
  if (state.status === 'done') return 'done'
  if (stage < state.stage) return 'done'
  return stage === state.stage ? 'current' : 'upcoming'
}

/** Open a stage: from its first beat while playing, finished while stepping. */
function enter(state: RunState, stage: number): RunState {
  return { ...state, status: 'running', stage, beat: state.playing ? 0 : lastBeat(stage) }
}

function finish(state: RunState): RunState {
  return { ...state, status: 'done', stage: LAST_STAGE, beat: lastBeat(LAST_STAGE), playing: false }
}

function begin(state: RunState, reduced: boolean): RunState {
  return {
    status: 'running',
    stage: 0,
    beat: reduced ? lastBeat(0) : 0,
    playing: !reduced,
    speed: state.speed,
    reduced,
  }
}

export function runReducer(state: RunState, action: RunAction): RunState {
  switch (action.type) {
    case 'start':
      return begin(state, action.reduced ?? state.reduced)
    case 'replay':
      return begin(state, state.reduced)
    case 'exit':
      return { ...INITIAL_RUN, speed: state.speed, reduced: state.reduced }
    case 'speed':
      return { ...state, speed: action.speed }
    case 'reducedMotion':
      if (action.reduced === state.reduced) return state
      // Motion switched off mid-run: stop the clock and show the stage finished.
      if (action.reduced && state.status === 'running')
        return { ...state, reduced: true, playing: false, beat: lastBeat(state.stage) }
      return { ...state, reduced: action.reduced }
    default:
      break
  }

  if (state.status === 'idle') return state

  switch (action.type) {
    case 'tick':
      if (state.status !== 'running' || !state.playing) return state
      if (state.beat < lastBeat(state.stage)) return { ...state, beat: state.beat + 1 }
      return state.stage < LAST_STAGE ? enter(state, state.stage + 1) : finish(state)
    case 'pause':
      return state.playing ? { ...state, playing: false } : state
    case 'resume':
      if (state.reduced || state.playing || state.status !== 'running') return state
      return { ...state, playing: true }
    case 'next':
      if (state.status === 'done') return state
      // Stepping through a half-revealed stage: finish it before moving on.
      if (!state.playing && state.beat < lastBeat(state.stage)) return { ...state, beat: lastBeat(state.stage) }
      return state.stage < LAST_STAGE ? enter(state, state.stage + 1) : finish(state)
    case 'back':
      if (state.stage === 0) return enter({ ...state, playing: false }, 0)
      return enter({ ...state, playing: false }, state.stage - 1)
    case 'jump': {
      if (!Number.isInteger(action.stage) || action.stage < 0 || action.stage > LAST_STAGE) return state
      // Leaving the finished report to look at a stage again is stepping, not a new run.
      return enter(state.status === 'done' ? { ...state, playing: false } : state, action.stage)
    }
    default:
      return state
  }
}
