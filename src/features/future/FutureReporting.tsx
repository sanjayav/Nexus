import { useContext, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { motion } from 'framer-motion'
import { FrameworkContext } from '../../lib/frameworks'
import { useHome } from '../../lib/queries'
import { useAuth } from '../../lib/session'
import { defaultConfig, type RunConfig } from './mock'
import { useRun } from './useRun'
import { EASE } from './stage'
import Landing from './Landing'
import RunView from './RunView'
import './future.css'

/**
 * `/future` — Future Reporting (beta): a guided, illustrative preview of an
 * AI agent producing a sustainability report end to end.
 *
 * Two states: the setup (a year, the frameworks, the language and an optional
 * priority, then "Report for me") and the run (the six stages of the cycle
 * played on a canvas). It is a mock and says so on every screen: the data is
 * the sample set in ./mock, nothing is written and no model is called. The
 * only requests are the ones the shell already makes; the open period and the
 * active framework are read from their caches to prefill the setup.
 */
export default function FutureReporting() {
  const { i18n } = useTranslation()
  const { user } = useAuth()
  const home = useHome(Boolean(user))
  const framework = useContext(FrameworkContext)?.active ?? null
  const { state, dispatch, start } = useRun()

  const periodLabel = home.data?.period?.label ?? null
  const [config, setConfig] = useState<RunConfig>(() =>
    defaultConfig({ periodLabel, activeFramework: framework?.id, uiLanguage: i18n.language }),
  )
  // The home payload may land after the first paint: adopt its year until the visitor has chosen one.
  const touched = useRef(false)
  useEffect(() => {
    if (touched.current) return
    setConfig((c) => ({
      ...c,
      year: defaultConfig({ periodLabel, activeFramework: framework?.id, uiLanguage: i18n.language }).year,
    }))
  }, [periodLabel, framework?.id, i18n.language])

  const running = state.status !== 'idle'
  return (
    <div data-testid="future-reporting" data-run={state.status} className="mx-auto w-full max-w-[1240px]">
      {/* Enter only: the view being left goes at once, so a click is answered in the same frame. */}
      <motion.div
        key={running ? 'run' : 'setup'}
        initial={state.reduced ? false : { opacity: 0, transform: 'translateY(8px)' }}
        animate={{ opacity: 1, transform: 'translateY(0px)' }}
        transition={{ duration: 0.32, ease: EASE }}
      >
        {running ? (
          <RunView state={state} dispatch={dispatch} config={config} />
        ) : (
          <Landing
            config={config}
            onChange={(next) => {
              touched.current = true
              setConfig(next)
            }}
            onStart={start}
          />
        )}
      </motion.div>
    </div>
  )
}
