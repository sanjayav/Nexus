import { RefreshCw, Settings } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button, ButtonLink, Illustration } from '../ui'

/**
 * Shown when a data page finds no disclosure items for the active framework:
 * the framework is not enabled for this workspace, or the reference catalogue
 * has not been seeded on this database (`npm run db:seed:reference`).
 * Schema and reference data are operator concerns — the app never runs DDL.
 */
export default function SetupGuard({
  title,
  message,
  onReady,
}: {
  title?: string
  message?: string
  onReady?: () => void
}) {
  const { t } = useTranslation()
  return (
    <div className="min-h-[60vh] flex items-center justify-center px-4">
      <div className="surface-paper max-w-lg w-full p-8 text-center" role="status">
        <Illustration name="setup" size={128} className="mx-auto" />
        <h2 className="type-h2 text-[var(--text-primary)] mt-4">{title ?? t('onboarding.guard.title')}</h2>
        <p className="text-small text-[var(--text-secondary)] mt-2 mb-6 break-words">
          {message ?? t('onboarding.guard.message')}
        </p>
        <div className="flex items-center justify-center gap-2 flex-wrap">
          <ButtonLink
            to="/settings?tab=frameworks"
            variant="primary"
            icon={<Settings className="h-4 w-4" aria-hidden />}
          >
            {t('onboarding.guard.openSettings')}
          </ButtonLink>
          <Button
            variant="secondary"
            icon={<RefreshCw className="h-4 w-4" aria-hidden />}
            onClick={() => (onReady ? onReady() : window.location.reload())}
          >
            {t('onboarding.guard.checkAgain')}
          </Button>
        </div>
      </div>
    </div>
  )
}
