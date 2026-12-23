import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { motion } from 'framer-motion'
import { ArrowRight } from 'lucide-react'
import { Button, ButtonLink } from '../../ui'
import { SPINE_ROUTES } from '../../lib/journey'
import { firstOpen, useCanOpen } from '../../lib/routeAccess'
import { useAssistant } from '../../lib/assistantSlot'
import { EASE } from './stage'
import './stages/publish/publish.css'

const WAYS_IN = ['plan', 'collect', 'reports'] as const

/**
 * The end of the run, as the foot of the canvas: where to go next in the real
 * product. One way in is the primary action, the rest sit beside it. Every
 * link is a route the session may open (the same rule as the rest of the
 * shell); the assistant button appears only when the assistant is mounted.
 */
export default function Closing({ instant }: { instant: boolean }) {
  const { t } = useTranslation()
  const can = useCanOpen()
  const assistant = useAssistant()
  const routes = {
    plan: firstOpen(can, ...SPINE_ROUTES.plan),
    collect: firstOpen(can, ...SPINE_ROUTES.collect),
    reports: firstOpen(can, ...SPINE_ROUTES.publish),
  }
  const open = WAYS_IN.filter((id) => routes[id])
  const primary = open.at(0)
  const others = open.slice(1)

  // The run ends here: bring the next steps on screen and tell assistive tech where it is.
  const panel = useRef<HTMLElement>(null)
  useEffect(() => {
    const el = panel.current
    if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [])

  return (
    <div className="fr-foot">
      <motion.section
        ref={panel}
        data-testid="future-done"
        aria-labelledby="future-done-title"
        initial={instant ? false : { opacity: 0, transform: 'translateY(8px)' }}
        animate={{ opacity: 1, transform: 'translateY(0px)' }}
        transition={{ duration: 0.36, ease: EASE }}
        className="fr-foot-grid relative scroll-mb-[72px] border-t border-[var(--color-accent-line)] bg-[var(--color-accent-tint)] px-5 py-2.5 sm:px-6"
      >
        <div className="min-w-0">
          <h2 id="future-done-title" className="type-h2 font-display text-[var(--text-primary)]">
            {t('future.publish.summary.title')}
          </h2>
          <p className="mt-0.5 text-small text-[var(--text-secondary)]" style={{ textWrap: 'pretty' }}>
            {t('future.publish.summary.body')}
          </p>
        </div>
        <div className="fr-foot-actions">
          {primary && (
            <ButtonLink to={routes[primary] ?? '/'} variant="primary" size="lg" data-testid={`future-cta-${primary}`}>
              {t(`future.publish.cta.${primary}`)}
              <ArrowRight className="h-4 w-4" aria-hidden />
            </ButtonLink>
          )}
          <div className="fr-foot-links -mx-2">
            {others.map((id) => (
              <ButtonLink key={id} to={routes[id] ?? '/'} variant="ghost" size="sm" data-testid={`future-cta-${id}`}>
                {t(`future.publish.cta.${id}`)}
              </ButtonLink>
            ))}
            {assistant.available && (
              <Button
                variant="ghost"
                size="sm"
                data-testid="future-cta-assistant"
                onClick={() => {
                  if (!assistant.open) assistant.toggle()
                }}
              >
                {t('future.publish.cta.assistant')}
              </Button>
            )}
          </div>
        </div>
      </motion.section>
    </div>
  )
}
