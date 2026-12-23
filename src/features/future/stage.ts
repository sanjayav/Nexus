import { createContext, useContext } from 'react'
import type { RunConfig, RunTotals } from './mock'
import type { Speed } from './run'

/** What a stage canvas may know about the run: the beat on screen, how it is being shown, and the setup. */
export interface StageContextValue {
  /** Latest revealed beat of the stage on screen. */
  beat: number
  playing: boolean
  /** Reduced motion: no drawing, counting or streaming, only final states. */
  instant: boolean
  /** The stage is shown finished and the clock is stopped (stepping): timed effects show their end state. */
  settled: boolean
  speed: Speed
  config: RunConfig
  totals: RunTotals
}

export const StageContext = createContext<StageContextValue | null>(null)

export function useStage(): StageContextValue {
  const ctx = useContext(StageContext)
  if (!ctx) throw new Error('useStage must be used inside the run view')
  return ctx
}

/** The run's one curve: a strong ease-out, so things arrive quickly and settle. */
export const EASE: [number, number, number, number] = [0.23, 1, 0.32, 1]
