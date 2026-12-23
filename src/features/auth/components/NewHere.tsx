import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ArrowRight } from 'lucide-react'
import { TRIAL_DAYS } from '../../../../shared/subscription'

/**
 * Below the sign-in form: the other ways in. A free trial for newcomers is the
 * first row of one bordered group; the read-only demo (`children`, when the
 * deployment has one) is the second. Invited colleagues are pointed to their
 * invitation e-mail underneath.
 */
export default function NewHere({ children }: { children?: ReactNode }) {
  const { t } = useTranslation()
  return (
    <div className="space-y-3 pt-1">
      <div className="divide-y divide-[var(--border-default)] overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-[var(--bg-primary)]">
        <Link
          to="/signup"
          data-testid="start-trial"
          className="auth-row flex min-h-[56px] items-center gap-3 px-3.5 py-2.5 transition-colors duration-micro ease-out hover:bg-[var(--bg-hover)] focus-visible:-outline-offset-2"
        >
          <span className="min-w-0 flex-1">
            <span className="block text-small font-medium text-[var(--text-primary)]">{t('auth.login.newTitle')}</span>
            <span className="mt-0.5 block text-caption text-[var(--text-secondary)]">
              {t('auth.login.newBody', { days: TRIAL_DAYS })}
            </span>
          </span>
          <ArrowRight className="auth-row-arrow h-4 w-4 flex-shrink-0 text-[var(--text-tertiary)]" aria-hidden />
        </Link>
        {children}
      </div>
      <p className="text-caption text-[var(--text-tertiary)]">{t('auth.login.invited')}</p>
    </div>
  )
}
