import { ArrowLeft, Home } from 'lucide-react'
import { useLocation } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Button, ButtonLink, Illustration } from '../ui'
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
      className="flex min-h-[60vh] flex-col items-center justify-center px-6 py-12 text-center"
      data-testid="forbidden-page"
    >
      <div className="relative mb-6">
        <Illustration name="filtered" size={160} />
        <span className="absolute -bottom-1 left-1/2 inline-flex h-6 -translate-x-1/2 items-center rounded-full border border-[var(--border-default)] bg-[var(--bg-secondary)] px-2 type-caption font-semibold tabular-nums text-[var(--text-secondary)]">
          {t('forbidden.code')}
        </span>
      </div>
      <h1 className="type-h1 mb-2 text-[var(--text-primary)]">{t('forbidden.title')}</h1>
      <p className="type-body mb-7 max-w-md text-[var(--text-secondary)]">{t('forbidden.body', { path: pathname })}</p>
      <div className="flex flex-wrap items-center justify-center gap-3">
        <Button
          variant="secondary"
          size="lg"
          icon={<ArrowLeft className="h-4 w-4" aria-hidden />}
          onClick={() => window.history.back()}
        >
          {t('forbidden.back')}
        </Button>
        <ButtonLink to={homeRouteFor(user)} variant="primary" size="lg" icon={<Home className="h-4 w-4" aria-hidden />}>
          {t('forbidden.home')}
        </ButtonLink>
      </div>
    </div>
  )
}
