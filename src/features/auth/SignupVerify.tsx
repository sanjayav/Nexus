import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowLeft } from 'lucide-react'
import { ButtonLink, SealCheck } from '../../ui'
import { dur, ease } from '../../ui/motion'
import { useAuth } from '../../lib/session'
import type { AuthUser } from '../../lib/api/auth'
import AuthShell from './components/AuthShell'
import AuthHeading from './components/AuthHeading'
import SignupSteps from './components/SignupSteps'
import VerifyCode from './components/VerifyCode'
import FormAlert from './components/FormAlert'
import { clearPending, loadPending, type PendingSignup } from './signupSession'

/** Pause on the success seal before landing on the setup checklist. */
const SUCCESS_HOLD_MS = 1100

function fromState(state: unknown): PendingSignup | null {
  const p = state as Partial<PendingSignup> | null
  return p && typeof p.verificationId === 'string' && typeof p.email === 'string' ? (p as PendingSignup) : null
}

/**
 * /signup/verify — enter the code e-mailed by /signup. Success signs the new
 * administrator in and lands on /setup with the trial running. Without a
 * pending sign-up in this tab (opened directly, or it ran out) it explains
 * and offers to start again. "Already have an account? Sign in" is always
 * offered: an address that already has an account gets a sign-in e-mail
 * instead of a code.
 */
export default function SignupVerify() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const location = useLocation()
  const { signInWithToken } = useAuth()
  const [pending, setPending] = useState<PendingSignup | null>(() => fromState(location.state) ?? loadPending())
  const [restartKey, setRestartKey] = useState<string | null>(null)
  const [done, setDone] = useState(false)

  async function onVerified(token: string, user: AuthUser) {
    clearPending()
    await signInWithToken(token, user)
    setDone(true)
    window.setTimeout(() => void navigate(user.homeRoute || '/setup', { replace: true }), SUCCESS_HOLD_MS)
  }

  function restart(key: string) {
    clearPending()
    setPending(null)
    setRestartKey(key)
  }

  return (
    <AuthShell hero="trial">
      <AnimatePresence mode="wait" initial={false}>
        {done ? (
          <motion.div
            key="done"
            className="space-y-5 py-6"
            role="status"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: dur.base, ease: ease.out }}
            data-testid="signup-success"
          >
            <SealCheck size={64} ripple />
            <AuthHeading title={t('auth.verify.successTitle')}>{t('auth.verify.successBody')}</AuthHeading>
          </motion.div>
        ) : pending ? (
          <motion.div
            key="verify"
            className="space-y-6"
            exit={{ opacity: 0, y: -4, transition: { duration: dur.fast, ease: ease.out } }}
          >
            <SignupSteps step={2} />
            <AuthHeading id="verify-title" title={t('auth.verify.title')}>
              {t('auth.verify.subtitle', { email: pending.email })}
            </AuthHeading>
            <VerifyCode pending={pending} onPendingChange={setPending} onVerified={onVerified} onRestart={restart} />
            <Footer />
          </motion.div>
        ) : (
          <motion.div
            key="restart"
            className="space-y-6"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: dur.base, ease: ease.out }}
            data-testid="signup-restart"
          >
            <AuthHeading title={t('auth.verify.restartTitle')}>{t('auth.verify.restartBody')}</AuthHeading>
            {restartKey && <FormAlert>{t(restartKey)}</FormAlert>}
            <ButtonLink to="/signup" variant="primary" size="xl" fullWidth>
              {t('auth.verify.startAgain')}
            </ButtonLink>
            <Footer />
          </motion.div>
        )}
      </AnimatePresence>
    </AuthShell>
  )
}

function Footer() {
  const { t } = useTranslation()
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-5 text-small text-[var(--text-secondary)]">
      <Link to="/signup" className="inline-flex items-center gap-1.5 hover:underline underline-offset-4">
        <ArrowLeft className="h-4 w-4" aria-hidden />
        {t('auth.verify.changeEmail')}
      </Link>
      <span>
        {t('auth.signup.haveAccount')}{' '}
        <Link
          to="/login"
          className="font-medium text-[var(--text-link)] hover:underline underline-offset-4"
          data-testid="verify-sign-in"
        >
          {t('auth.signup.signIn')}
        </Link>
      </span>
    </div>
  )
}
