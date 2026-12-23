import { Link, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { TRIAL_DAYS } from '../../../shared/subscription'
import AuthShell from './components/AuthShell'
import AuthHeading from './components/AuthHeading'
import SignupForm from './components/SignupForm'
import SignupSteps from './components/SignupSteps'

/**
 * /signup — start a 90-day free trial: create an organisation and its first
 * administrator. Nothing is created until the e-mailed code is entered on
 * /signup/verify. Invited people do not sign up here: they open the link in
 * their invitation e-mail (/register?token=…).
 */
export default function Signup() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  return (
    <AuthShell width="wide">
      <div className="auth-stagger space-y-5">
        <SignupSteps step={1} />
        <AuthHeading id="signup-title" title={t('auth.signup.title', { days: TRIAL_DAYS })}>
          {t('auth.signup.subtitle')}
        </AuthHeading>
        <SignupForm onPending={(p) => void navigate('/signup/verify', { state: p })} />
        <div className="space-y-1.5 border-t border-[var(--border-default)] pt-4 text-small text-[var(--text-secondary)]">
          <p>
            {t('auth.signup.haveAccount')}{' '}
            <Link to="/login" className="font-medium text-[var(--text-link)] hover:underline underline-offset-4">
              {t('auth.signup.signIn')}
            </Link>
          </p>
          <p className="text-caption text-[var(--text-tertiary)]">{t('auth.signup.invitedNote')}</p>
        </div>
      </div>
    </AuthShell>
  )
}
