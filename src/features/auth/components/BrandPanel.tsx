import { lazy, Suspense, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { BrandPhase } from './BrandCanvas'

const BrandCanvas = lazy(() => import('./BrandCanvas'))

/** One stage of the story stays in front for this long before the next takes over. */
const PHASE_MS = 5200
const STAGES = ['collect', 'check', 'draft'] as const

/** True from the `xl` breakpoint up, where the panel has room to be legible. */
function useWide() {
  const query = '(min-width: 1280px)'
  const [wide, setWide] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const media = window.matchMedia(query)
    const on = () => setWide(media.matches)
    on()
    media.addEventListener('change', on)
    return () => media.removeEventListener('change', on)
  }, [])
  return wide
}

/**
 * The stage in front. Advances on a timer that stops while the tab is hidden;
 * people who asked for reduced motion get the still composition (`all`).
 */
function usePhase(active: boolean): BrandPhase {
  const [phase, setPhase] = useState<BrandPhase>(0)
  const [still, setStill] = useState(false)
  useEffect(() => {
    if (!active) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setStill(true)
      return
    }
    let timer = 0
    const advance = () => setPhase((p) => (p === 'all' ? 0 : (((p + 1) % 3) as 0 | 1 | 2)))
    const start = () => {
      window.clearInterval(timer)
      timer = window.setInterval(advance, PHASE_MS)
    }
    // Coming back to the tab starts the next stage from its beginning, so the
    // hairline that times it and the timer agree again.
    const onVisibility = () => {
      if (document.hidden) {
        window.clearInterval(timer)
        return
      }
      advance()
      start()
    }
    start()
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [active])
  return still ? 'all' : phase
}

/**
 * BrandPanel — the right half of the pre-login pages from 1280 px up: the
 * animated diagram (lazy, so it costs nothing on first paint and is never
 * fetched on a phone), one line that says what Nexus does, and the three
 * things it does for the reader. The line above the current benefit fills
 * while the diagram plays that stage, so words and picture tell one story.
 */
export default function BrandPanel() {
  const { t } = useTranslation()
  const wide = useWide()
  const phase = usePhase(wide)
  if (!wide) return null
  return (
    <aside
      className="sticky top-0 hidden h-[100dvh] p-3 pl-0 xl:block"
      aria-label={t('auth.brand.aria')}
      data-testid="brand-panel"
    >
      <div className="relative flex h-full flex-col justify-end overflow-hidden rounded-float border border-[var(--border-default)] bg-[var(--bg-primary)] shadow-[inset_0_1px_0_color-mix(in_srgb,var(--text-primary)_7%,transparent)]">
        <div className="auth-panel-grid pointer-events-none absolute inset-0" aria-hidden />
        <Suspense fallback={null}>
          <BrandCanvas phase={phase} />
        </Suspense>

        <div className="auth-fade relative px-10 pb-10 2xl:px-16 2xl:pb-14">
          <h2
            className="type-display max-w-[18ch] text-[var(--text-primary)] [word-break:keep-all]"
            style={{ textWrap: 'balance' }}
          >
            {t('auth.brand.headline')}
          </h2>
          <ol className="mt-9 grid grid-cols-3 gap-6">
            {STAGES.map((s, i) => {
              const active = phase === i
              const lit = active || phase === 'all'
              return (
                <li key={s} className="auth-benefit" data-active={active}>
                  <div className="relative h-px bg-[var(--border-strong)]" aria-hidden>
                    <div className="auth-benefit-bar absolute inset-0" />
                  </div>
                  <p
                    className={`auth-benefit-title mt-4 text-small font-medium ${lit ? 'text-[var(--text-primary)]' : 'text-[var(--text-secondary)]'}`}
                  >
                    {t(`auth.brand.stages.${s}.title`)}
                  </p>
                  <p
                    className={`auth-benefit-body mt-1.5 text-caption ${lit ? 'text-[var(--text-secondary)]' : 'text-[var(--text-tertiary)]'}`}
                  >
                    {t(`auth.brand.stages.${s}.body`)}
                  </p>
                </li>
              )
            })}
          </ol>
        </div>
      </div>
    </aside>
  )
}
