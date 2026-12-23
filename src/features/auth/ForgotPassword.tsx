import { useState, type FormEvent } from 'react'
import { ArrowLeft, MailCheck } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { AnimatePresence, motion } from 'framer-motion'
import { auth as authApi } from '../../lib/api/auth'
import { errorMessage } from '../../lib/http/client'
import { ButtonLink } from '../../ui'
import { dur, ease } from '../../ui/motion'
import AuthShell from './components/AuthShell'
import AuthField from './components/AuthField'
import AuthHeading from './components/AuthHeading'
import AuthSubmit from './components/AuthSubmit'
import { AnimatedAlert } from './components/FormAlert'

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/**
 * /forgot-password — always answers with the same confirmation, whether or
 * not the address has an account (no user enumeration).
 */
export default function ForgotPassword() {
  const { t } = useTranslation()
  const [email, setEmail] = useState('')
  const [touched, setTouched] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const invalid = !EMAIL.test(email.trim())

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setTouched(true)
    if (invalid) return
    setLoading(true)
    try {
      await authApi.forgotPassword(email.trim().toLowerCase())
      setSubmitted(true)
    } catch (err) {
      setError(errorMessage(err) || t('auth.forgot.genericError'))
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthShell>
      <AnimatePresence mode="wait" initial={false}>
        {submitted ? (
          <motion.div
            key="sent"
            className="space-y-5"
            role="status"
            initial={{ opacity: 0, x: 20, filter: 'blur(4px)' }}
            animate={{ opacity: 1, x: 0, filter: 'blur(0px)' }}
            transition={{ duration: 0.28, ease: ease.out }}
          >
            <MailSent />
            <AuthHeading title={t('auth.forgot.checkEmail')}>{t('auth.forgot.sentBody')}</AuthHeading>
            <p className="text-small text-[var(--text-tertiary)]">{t('auth.forgot.spamHint')}</p>
            <ButtonLink
              to="/login"
              variant="secondary"
              size="xl"
              fullWidth
              icon={<ArrowLeft className="h-4 w-4" aria-hidden />}
            >
              {t('auth.backToSignIn')}
            </ButtonLink>
          </motion.div>
        ) : (
          <motion.div
            key="form"
            className="auth-stagger space-y-6"
            exit={{ opacity: 0, x: -20, filter: 'blur(4px)', transition: { duration: dur.fast } }}
          >
            <AuthHeading id="forgot-title" title={t('auth.forgot.title')}>
              {t('auth.forgot.subtitle')}
            </AuthHeading>
            <AnimatedAlert message={error} />
            <form onSubmit={(e) => void submit(e)} noValidate aria-labelledby="forgot-title" className="space-y-4">
              <AuthField
                id="email"
                type="email"
                autoComplete="email"
                label={t('login.email')}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                onBlur={() => setTouched(true)}
                required
                error={touched && invalid ? t('auth.register.errors.email') : null}
                placeholder={t('auth.signup.emailPlaceholder')}
              />
              <AuthSubmit state={loading ? 'loading' : 'idle'}>{t('auth.forgot.send')}</AuthSubmit>
              <ButtonLink
                to="/login"
                variant="ghost"
                size="lg"
                fullWidth
                icon={<ArrowLeft className="h-4 w-4" aria-hidden />}
              >
                {t('auth.backToSignIn')}
              </ButtonLink>
            </form>
          </motion.div>
        )}
      </AnimatePresence>
    </AuthShell>
  )
}

/** The confirmation glyph: a quiet tile in the accent tint, so the page reads as "done" at a glance. */
function MailSent() {
  return (
    <span
      className="inline-flex h-11 w-11 items-center justify-center rounded-[var(--radius-lg)] border border-[var(--color-accent-line)] bg-[var(--color-accent-tint)] text-[var(--color-accent)]"
      aria-hidden
    >
      <MailCheck className="h-5 w-5" strokeWidth={1.6} />
    </span>
  )
}
