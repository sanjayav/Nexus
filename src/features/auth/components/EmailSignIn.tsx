import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ArrowRight, Fingerprint, Loader2, Lock, Mail } from 'lucide-react'
import { auth as authApi } from '../../../lib/api/auth'
import { errorMessage } from '../../../lib/http/client'
import AuthField from './AuthField'
import { AnimatedAlert } from './FormAlert'
import { useSsoDiscovery } from './useSsoDiscovery'

/**
 * E-mail + password sign-in. When the e-mail's organisation uses single
 * sign-on (WorkOS discovery) the password gives way to "Continue with SSO",
 * with a way back to the password.
 */
export default function EmailSignIn({
  initialEmail,
  error,
  busy,
  onSubmit,
}: {
  initialEmail: string
  error: string | null
  busy: boolean
  onSubmit: (email: string, password: string) => void
}) {
  const { t } = useTranslation()
  const [email, setEmail] = useState(initialEmail)
  const [password, setPassword] = useState('')
  const sso = useSsoDiscovery(email)
  const [ssoBusy, setSsoBusy] = useState(false)
  const [ssoError, setSsoError] = useState<string | null>(null)

  async function continueWithSso() {
    setSsoError(null)
    setSsoBusy(true)
    try {
      const { authorizationUrl } = await authApi.ssoInitiate(
        sso.connectionId ? { connectionId: sso.connectionId } : { email },
      )
      window.location.assign(authorizationUrl)
    } catch (e) {
      setSsoBusy(false)
      setSsoError(errorMessage(e) || t('auth.login.ssoStartFailed'))
    }
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    onSubmit(email.trim(), password)
  }
  const shown = ssoError ?? error
  return (
    <div className="space-y-4">
      <button
        type="button"
        onClick={() => void continueWithSso()}
        disabled={ssoBusy || busy}
        aria-label={t('auth.sso.aria')}
        aria-busy={ssoBusy}
        className="btn-secondary h-11 w-full text-[14px] font-semibold"
      >
        {ssoBusy ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
        ) : (
          <Fingerprint className="h-4 w-4 text-[var(--color-brand)]" aria-hidden />
        )}
        {t('auth.sso.continueEnterprise')}
      </button>

      <div className="flex items-center gap-3 py-1" aria-hidden>
        <div className="h-px flex-1 bg-[var(--border-default)]" />
        <span className="whitespace-nowrap text-caption text-[var(--text-tertiary)]">
          {t('auth.login.orCredentials')}
        </span>
        <div className="h-px flex-1 bg-[var(--border-default)]" />
      </div>

      <AnimatedAlert id="login-error" message={shown} />

      <form onSubmit={submit} noValidate aria-labelledby="form-title" className="space-y-4">
        <AuthField
          id="email"
          type="email"
          autoComplete="email"
          icon={Mail}
          label={t('login.email')}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          aria-required="true"
          aria-invalid={shown ? true : undefined}
          aria-describedby={shown ? 'login-error' : undefined}
          placeholder={t('auth.signup.emailPlaceholder')}
        />
        {sso.available ? (
          <div className="space-y-3">
            <p className="rounded-[var(--radius-lg)] border border-[var(--status-success-line)] bg-[var(--status-success-soft)] px-3.5 py-3 text-small text-[var(--text-secondary)]">
              {t('auth.sso.enabledForDomain')}
            </p>
            <button
              type="button"
              onClick={() => void continueWithSso()}
              disabled={ssoBusy}
              className="btn-primary h-11 w-full text-[14px]"
            >
              {ssoBusy ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              ) : (
                <>
                  <span>{t('auth.sso.continue')}</span>
                  <ArrowRight className="h-4 w-4" aria-hidden />
                </>
              )}
            </button>
            <button
              type="button"
              onClick={sso.dismiss}
              className="h-10 w-full rounded-[var(--radius-md)] text-center text-small text-[var(--text-secondary)] hover:underline underline-offset-4"
            >
              {t('auth.sso.usePassword')}
            </button>
          </div>
        ) : (
          <>
            <AuthField
              id="password"
              type="password"
              autoComplete="current-password"
              icon={Lock}
              label={t('login.password')}
              labelAside={
                <Link
                  to="/forgot-password"
                  className="rounded-sm text-small font-medium text-[var(--text-link)] hover:underline underline-offset-4"
                >
                  {t('login.forgotPassword')}
                </Link>
              }
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              aria-required="true"
              aria-invalid={shown ? true : undefined}
              aria-describedby={shown ? 'login-error' : undefined}
            />
            <button type="submit" disabled={busy} aria-busy={busy} className="btn-primary h-11 w-full text-[14px]">
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              ) : (
                <>
                  <span>{t('login.signIn')}</span>
                  <ArrowRight className="h-4 w-4" aria-hidden />
                </>
              )}
            </button>
          </>
        )}
      </form>
    </div>
  )
}
