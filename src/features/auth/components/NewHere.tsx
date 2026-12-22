import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ArrowRight, Mail } from 'lucide-react'
import { TRIAL_DAYS } from '../../../../shared/subscription'

/**
 * Below the sign-in form: the way in for newcomers (a free trial) and for
 * invited colleagues (their invitation e-mail), side by side.
 */
export default function NewHere() {
  const { t } = useTranslation()
  return (
    <div className="space-y-3 border-t border-[var(--border-subtle)] pt-5">
      <Link
        to="/signup"
        data-testid="start-trial"
        className="group flex items-center justify-between gap-3 rounded-[var(--radius-xl)] border border-[var(--border-default)] bg-[var(--bg-primary)] px-4 py-3 shadow-[var(--shadow-card)] transition-[border-color,box-shadow] duration-150 hover:border-[var(--border-strong)] hover:shadow-[var(--shadow-raised)]"
      >
        <span className="min-w-0">
          <span className="block text-small font-semibold text-[var(--text-primary)]">{t('auth.login.newTitle')}</span>
          <span className="block text-caption text-[var(--text-secondary)]">
            {t('auth.login.newBody', { days: TRIAL_DAYS })}
          </span>
        </span>
        <ArrowRight
          className="h-4 w-4 flex-shrink-0 text-[var(--text-tertiary)] transition-transform duration-150 group-hover:translate-x-0.5"
          aria-hidden
        />
      </Link>
      <p className="flex items-start gap-2 text-caption text-[var(--text-tertiary)]">
        <Mail className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" aria-hidden />
        <span>{t('auth.login.invited')}</span>
      </p>
    </div>
  )
}
