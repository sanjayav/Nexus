import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ArrowRight } from 'lucide-react'
import { TRIAL_DAYS } from '../../../../shared/subscription'

/**
 * Below the sign-in form: the way in for newcomers (a free trial) and for
 * invited colleagues (their invitation e-mail). Plain lines under a hairline.
 */
export default function NewHere() {
  const { t } = useTranslation()
  return (
    <div className="space-y-3 border-t border-[var(--border-default)] pt-5">
      <div>
        <Link
          to="/signup"
          data-testid="start-trial"
          className="group inline-flex items-center gap-1.5 rounded-control text-small font-medium text-[var(--text-primary)] underline-offset-4 hover:underline"
        >
          {t('auth.login.newTitle')}
          <ArrowRight
            className="h-3.5 w-3.5 flex-shrink-0 text-[var(--text-tertiary)] transition-transform duration-micro ease-out group-hover:translate-x-0.5"
            aria-hidden
          />
        </Link>
        <p className="mt-1 text-caption text-[var(--text-secondary)]">
          {t('auth.login.newBody', { days: TRIAL_DAYS })}
        </p>
      </div>
      <p className="text-caption text-[var(--text-tertiary)]">{t('auth.login.invited')}</p>
    </div>
  )
}
