import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, ArrowRight, Loader2, Mail } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { AnimatePresence, motion } from 'framer-motion'
import { auth as authApi } from '../../lib/api/auth'
import { errorMessage } from '../../lib/http/client'
import { ButtonLink, Illustration } from '../../ui'
import { dur, ease } from '../../ui/motion'
import AuthShell from './components/AuthShell'
import AuthField from './components/AuthField'
import AuthHeading from './components/AuthHeading'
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
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: dur.base, ease: ease.out }}
          >
            <Illustration name="inbox" size={112} />
            <AuthHeading title={t('auth.forgot.checkEmail')}>{t('auth.forgot.sentBody')}</AuthHeading>
            <p className="text-small text-[var(--text-tertiary)]">{t('auth.forgot.spamHint')}</p>
            <ButtonLink to="/login" size="xl" icon={<ArrowLeft className="h-4 w-4" aria-hidden />}>
              {t('auth.backToSignIn')}
            </ButtonLink>
          </motion.div>
        ) : (
          <motion.div key="form" className="space-y-6" exit={{ opacity: 0, y: -4, transition: { duration: dur.fast } }}>
            <AuthHeading id="forgot-title" title={t('auth.forgot.title')}>
              {t('auth.forgot.subtitle')}
            </AuthHeading>
            <AnimatedAlert message={error} />
            <form onSubmit={(e) => void submit(e)} noValidate aria-labelledby="forgot-title" className="space-y-4">
              <AuthField
                id="email"
                type="email"
                autoComplete="email"
                icon={Mail}
                label={t('login.email')}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                onBlur={() => setTouched(true)}
                required
                error={touched && invalid ? t('auth.register.errors.email') : null}
                placeholder={t('auth.signup.emailPlaceholder')}
              />
              <button
                type="submit"
                disabled={loading}
                aria-busy={loading}
                className="btn-primary h-11 w-full text-[14px]"
              >
                {loading ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                ) : (
                  <>
                    <span>{t('auth.forgot.send')}</span>
                    <ArrowRight className="h-4 w-4" aria-hidden />
                  </>
                )}
              </button>
              <Link
                to="/login"
                className="flex h-10 items-center justify-center gap-1.5 rounded-[var(--radius-md)] text-small text-[var(--text-secondary)] hover:underline underline-offset-4"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden />
                {t('auth.backToSignIn')}
              </Link>
            </form>
          </motion.div>
        )}
      </AnimatePresence>
    </AuthShell>
  )
}
