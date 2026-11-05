import { Link } from 'react-router-dom'
import { RefreshCw, Settings } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import Illustration from '../ui/Illustration'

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
        <p className="text-small text-[var(--text-secondary)] mt-2 mb-6 break-words">{message ?? t('onboarding.guard.message')}</p>
        <div className="flex items-center justify-center gap-2 flex-wrap">
          <Link to="/settings?tab=frameworks" className="btn-primary">
            <Settings className="w-4 h-4" aria-hidden /> {t('onboarding.guard.openSettings')}
          </Link>
          <button type="button" onClick={() => (onReady ? onReady() : window.location.reload())} className="btn-secondary">
            <RefreshCw className="w-4 h-4" aria-hidden /> {t('onboarding.guard.checkAgain')}
          </button>
        </div>
      </div>
    </div>
  )
}
