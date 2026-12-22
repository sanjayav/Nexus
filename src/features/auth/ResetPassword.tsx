import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowRight, Loader2, Lock } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { auth as authApi } from '../../lib/api/auth'
import { errorMessage } from '../../lib/http/client'
import { ButtonLink, Illustration, SealCheck } from '../../ui'
import AuthShell from './components/AuthShell'
import AuthField from './components/AuthField'
import AuthHeading from './components/AuthHeading'
import PasswordRules from './components/PasswordRules'
import { AnimatedAlert } from './components/FormAlert'
import { passwordOk } from './passwordPolicy'

/**
 * /reset-password?token=… — from the reset e-mail. Same password policy as
 * sign-up and invitations (shared/signup.ts); on success, back to sign-in.
 */
export default function ResetPassword() {
  const { t } = useTranslation()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const token = params.get('token') ?? ''
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [touched, setTouched] = useState({ password: false, confirm: false })
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [success, setSuccess] = useState(false)

  useEffect(() => {
    if (!success) return
    const id = window.setTimeout(() => void navigate('/login', { replace: true }), 1500)
    return () => window.clearTimeout(id)
  }, [success, navigate])

  const errs = {
    password: passwordOk(password) ? null : t('auth.signup.errors.password'),
    confirm: confirm === password ? null : t('auth.reset.mismatch'),
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setTouched({ password: true, confirm: true })
    if (errs.password || errs.confirm) return
    setLoading(true)
    try {
      await authApi.resetPassword(token, password)
      setSuccess(true)
    } catch (err) {
      setError(errorMessage(err) || t('auth.reset.failed'))
    } finally {
      setLoading(false)
    }
  }

  if (!token) {
    return (
      <AuthShell>
        <div className="space-y-5">
          <Illustration name="error" size={112} />
          <AuthHeading title={t('auth.reset.invalidLink')}>{t('auth.reset.missingToken')}</AuthHeading>
          <ButtonLink to="/forgot-password" variant="primary" size="xl">
            <span>{t('auth.reset.requestNew')}</span>
            <ArrowRight className="h-4 w-4" aria-hidden />
          </ButtonLink>
        </div>
      </AuthShell>
    )
  }

  return (
    <AuthShell>
      {success ? (
        <div className="space-y-4" role="status">
          <SealCheck size={56} ripple />
          <AuthHeading title={t('auth.reset.updated')}>{t('auth.reset.redirecting')}</AuthHeading>
        </div>
      ) : (
        <div className="space-y-6">
          <AuthHeading id="reset-title" title={t('auth.reset.title')}>
            {t('auth.reset.subtitle')}
          </AuthHeading>
          <AnimatedAlert message={error} />
          <form onSubmit={(e) => void submit(e)} noValidate aria-labelledby="reset-title" className="space-y-4">
            <div>
              <AuthField
                id="pw"
                type="password"
                autoComplete="new-password"
                icon={Lock}
                label={t('auth.reset.newPassword')}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                onBlur={() => setTouched((s) => ({ ...s, password: true }))}
                required
                error={touched.password ? errs.password : null}
                aria-describedby="pw-rules"
              />
              <PasswordRules id="pw-rules" password={password} />
            </div>
            <AuthField
              id="pw2"
              type="password"
              autoComplete="new-password"
              icon={Lock}
              label={t('auth.reset.confirmPassword')}
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              onBlur={() => setTouched((s) => ({ ...s, confirm: true }))}
              required
              error={touched.confirm ? errs.confirm : null}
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
                  <span>{t('auth.reset.submit')}</span>
                  <ArrowRight className="h-4 w-4" aria-hidden />
                </>
              )}
            </button>
          </form>
        </div>
      )}
    </AuthShell>
  )
}
