import { useState, type FormEvent } from 'react'
import { ArrowLeft } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { AnimatePresence, motion } from 'framer-motion'
import { auth as authApi } from '../../lib/api/auth'
import { errorMessage } from '../../lib/http/client'
import { Button, ButtonLink } from '../../ui'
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
                label={t('login.email')}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                onBlur={() => setTouched(true)}
                required
                error={touched && invalid ? t('auth.register.errors.email') : null}
                placeholder={t('auth.signup.emailPlaceholder')}
              />
              <Button type="submit" size="xl" fullWidth loading={loading}>
                {t('auth.forgot.send')}
              </Button>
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
