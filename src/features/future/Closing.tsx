import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowRight } from 'lucide-react'
import { Button, ButtonLink } from '../../ui'
import { SPINE_ROUTES } from '../../lib/journey'
import { firstOpen, useCanOpen } from '../../lib/routeAccess'
import { useAssistant } from '../../lib/assistantSlot'

/**
 * The end of the run: where to go next in the real product. Every link is a
 * route the session may open (the same rule as the rest of the shell); the
 * assistant button appears only when the assistant is mounted.
 */
export default function Closing() {
  const { t } = useTranslation()
  const can = useCanOpen()
  const assistant = useAssistant()
  const plan = firstOpen(can, ...SPINE_ROUTES.plan)
  const collect = firstOpen(can, ...SPINE_ROUTES.collect)
  const reports = firstOpen(can, ...SPINE_ROUTES.publish)
  const primary = plan ?? collect ?? reports

  // The run ends here: bring the next steps on screen and tell assistive tech where it is.
  const panel = useRef<HTMLElement>(null)
  useEffect(() => {
    const el = panel.current
    if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [])

  return (
    <section
      ref={panel}
      data-testid="future-done"
      aria-labelledby="future-done-title"
      className="mt-4 scroll-mb-6 rounded-float border border-[var(--color-accent-line)] bg-[var(--color-accent-tint)] px-5 py-5 sm:px-6"
    >
      <h2 id="future-done-title" className="type-h2 text-[var(--text-primary)]">
        {t('future.publish.summary.title')}
      </h2>
      <p className="mt-1.5 max-w-[60ch] text-body text-[var(--text-secondary)]">{t('future.publish.summary.body')}</p>
      <div className="mt-5 flex flex-wrap items-center gap-2">
        {plan && (
          <ButtonLink
            to={plan}
            variant={primary === plan ? 'primary' : 'secondary'}
            size="lg"
            data-testid="future-cta-plan"
          >
            {t('future.publish.cta.plan')}
            <ArrowRight className="h-4 w-4" aria-hidden />
          </ButtonLink>
        )}
        {collect && (
          <ButtonLink
            to={collect}
            variant={primary === collect ? 'primary' : 'secondary'}
            size="lg"
            data-testid="future-cta-collect"
          >
            {t('future.publish.cta.collect')}
            {primary === collect && <ArrowRight className="h-4 w-4" aria-hidden />}
          </ButtonLink>
        )}
        {reports && (
          <ButtonLink
            to={reports}
            variant={primary === reports ? 'primary' : 'secondary'}
            size="lg"
            data-testid="future-cta-reports"
          >
            {t('future.publish.cta.reports')}
            {primary === reports && <ArrowRight className="h-4 w-4" aria-hidden />}
          </ButtonLink>
        )}
        {assistant.available && (
          <Button
            variant="secondary"
            size="lg"
            data-testid="future-cta-assistant"
            onClick={() => {
              if (!assistant.open) assistant.toggle()
            }}
          >
            {t('future.publish.cta.assistant')}
          </Button>
        )}
      </div>
    </section>
  )
}
