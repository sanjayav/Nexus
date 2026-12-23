import { ArrowLeft } from 'lucide-react'
import { useAuth } from '../lib/session'
import { homeRouteFor } from '../lib/rbac'
import { useTranslation } from 'react-i18next'
import { Button, ButtonLink } from '../ui'

/**
 * 404 catch-all. Distinguishes between a typo in a deep link (offer the
 * user their role-appropriate home) and an unauthenticated visitor
 * (offer the login screen).
 */
export default function NotFound() {
  const { t } = useTranslation()
  const { user, isAuthenticated } = useAuth()
  const home = isAuthenticated ? homeRouteFor(user) : '/login'

  return (
    <div className="mx-auto flex min-h-[60vh] w-full max-w-[440px] flex-col justify-center px-6 py-12">
      <p className="type-figure type-display text-[var(--text-quaternary)]" aria-hidden>
        404
      </p>
      <h1 className="type-h1 mt-4 text-[var(--text-primary)]">{t('components.notFound.title')}</h1>
      <p className="mt-2 text-body text-[var(--text-secondary)]">{t('components.notFound.body')}</p>
      <div className="mt-6 flex flex-wrap items-center gap-2">
        <ButtonLink to={home} variant="primary">
          {isAuthenticated ? t('components.notFound.backToDashboard') : t('login.signIn')}
        </ButtonLink>
        <Button
          variant="secondary"
          icon={<ArrowLeft className="h-4 w-4" aria-hidden />}
          onClick={() => window.history.back()}
        >
          {t('components.notFound.goBack')}
        </Button>
      </div>
    </div>
  )
}
