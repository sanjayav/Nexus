import { useCallback, useEffect, useReducer, useState } from 'react'
import { useReducedMotion } from 'framer-motion'
import { INITIAL_RUN, beatDuration, runReducer, type RunAction, type RunState } from './run'

/** True while the tab is in front: a hidden tab should not play the run to an empty room. */
function usePageVisible(): boolean {
  const [visible, setVisible] = useState(() => typeof document === 'undefined' || !document.hidden)
  useEffect(() => {
    const onChange = () => setVisible(!document.hidden)
    document.addEventListener('visibilitychange', onChange)
    return () => document.removeEventListener('visibilitychange', onChange)
  }, [])
  return visible
}

/**
 * The run's state plus its clock. While the run is playing, one timeout per
 * beat sends `tick`; pausing, a hidden tab or reduced motion stop it. The
 * visitor's reduced-motion setting is mirrored into the state so the machine,
 * not each view, decides that stages appear finished.
 */
export function useRun(): { state: RunState; dispatch: (action: RunAction) => void; start: () => void } {
  const [state, dispatch] = useReducer(runReducer, INITIAL_RUN)
  const reduced = useReducedMotion() ?? false
  const visible = usePageVisible()

  useEffect(() => {
    dispatch({ type: 'reducedMotion', reduced })
  }, [reduced])

  const ticking = state.status === 'running' && state.playing && visible
  const hold = beatDuration(state)
  useEffect(() => {
    if (!ticking) return
    const id = window.setTimeout(() => dispatch({ type: 'tick' }), hold)
    return () => window.clearTimeout(id)
    // A new beat (or stage) restarts the timeout.
  }, [ticking, hold, state.stage, state.beat])

  const start = useCallback(() => dispatch({ type: 'start', reduced }), [reduced])
  return { state, dispatch, start }
}
