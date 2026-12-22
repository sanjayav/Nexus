import { ArrowLeft } from 'lucide-react'
import { useLocation } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Button, ButtonLink } from '../ui'
import { homeRouteFor } from '../lib/rbac'
import { useAuth } from '../lib/session'

/**
 * 403 — the signed-in user's role does not open this URL (shared/access
 * ROUTE_PERMISSIONS). The server enforces the same permissions on every
 * request; this page only keeps the user from landing on a screen whose
 * data calls would all be refused. Same frame as the 404 page (NotFound).
 */
export default function Forbidden() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const { pathname } = useLocation()
  return (
    <div
      className="mx-auto flex min-h-[60vh] w-full max-w-[440px] flex-col justify-center px-6 py-12"
      data-testid="forbidden-page"
    >
      <p className="type-figure type-display text-[var(--text-quaternary)]" aria-hidden>
        {t('forbidden.code')}
      </p>
      <h1 className="type-h1 mt-4 text-[var(--text-primary)]">{t('forbidden.title')}</h1>
      <p className="mt-2 text-body text-[var(--text-secondary)]">{t('forbidden.body', { path: pathname })}</p>
      <div className="mt-6 flex flex-wrap items-center gap-2">
        <ButtonLink to={homeRouteFor(user)} variant="primary">
          {t('forbidden.home')}
        </ButtonLink>
        <Button
          variant="secondary"
          icon={<ArrowLeft className="h-4 w-4" aria-hidden />}
          onClick={() => window.history.back()}
        >
          {t('forbidden.back')}
        </Button>
      </div>
    </div>
  )
}
