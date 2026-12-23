import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { auth as authApi } from '../../../lib/api/auth'
import { errorMessage } from '../../../lib/http/client'
import { Button } from '../../../ui'
import AuthField from './AuthField'
import { AnimatedAlert } from './FormAlert'
import { useSsoDiscovery } from './useSsoDiscovery'

/**
 * Single sign-on first, then e-mail + password under a hairline "or". When the
 * e-mail's organisation uses single sign-on (WorkOS discovery) the password
 * gives way to "Continue with SSO", with a way back to the password.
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
      <Button
        type="button"
        variant="secondary"
        size="xl"
        fullWidth
        onClick={() => void continueWithSso()}
        disabled={busy}
        loading={ssoBusy}
        aria-label={t('auth.sso.aria')}
      >
        {t('auth.sso.continueEnterprise')}
      </Button>

      <div className="flex items-center gap-3" aria-hidden>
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
            <p className="text-small text-[var(--text-secondary)]">{t('auth.sso.enabledForDomain')}</p>
            <Button type="button" size="xl" fullWidth onClick={() => void continueWithSso()} loading={ssoBusy}>
              {t('auth.sso.continue')}
            </Button>
            <Button type="button" variant="ghost" size="lg" fullWidth onClick={sso.dismiss}>
              {t('auth.sso.usePassword')}
            </Button>
          </div>
        ) : (
          <>
            <AuthField
              id="password"
              type="password"
              autoComplete="current-password"
              label={t('login.password')}
              labelAside={
                <Link
                  to="/forgot-password"
                  className="rounded-sm text-caption text-[var(--text-link)] underline-offset-4 hover:underline"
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
            <Button type="submit" size="xl" fullWidth loading={busy}>
              {t('login.signIn')}
            </Button>
          </>
        )}
      </form>
    </div>
  )
}
