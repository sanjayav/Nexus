import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowRight, Loader2 } from 'lucide-react'
import { auth as authApi, type AuthUser } from '../../../lib/api/auth'
import { errorMessage } from '../../../lib/http/client'
import { AnimatedAlert } from './FormAlert'
import { CodeInput } from '../../../ui'

/**
 * Step-up after a password or phone sign-in for accounts with two-factor
 * authentication: a 6-digit authenticator code (auto-submits), or a recovery
 * code typed in full.
 */
export default function MfaStep({
  tempToken,
  onSession,
  onCancel,
}: {
  tempToken: string
  onSession: (token: string, user: AuthUser) => Promise<void>
  onCancel: () => void
}) {
  const { t } = useTranslation()
  const [code, setCode] = useState('')
  const [recovery, setRecovery] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function verify(value: string) {
    const trimmed = value.trim()
    if (busy || (!recovery && trimmed.length !== 6) || (recovery && trimmed.length < 6)) return
    setBusy(true)
    setError(null)
    try {
      const res = await authApi.mfaVerify(tempToken, trimmed)
      await onSession(res.token, res.user)
    } catch (e) {
      setError(errorMessage(e) || t('auth.mfa.invalidCode'))
      setCode('')
      setBusy(false)
    }
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    void verify(code)
  }
  return (
    <form onSubmit={submit} noValidate className="space-y-5" aria-labelledby="form-title" data-testid="mfa-step">
      <AnimatedAlert id="mfa-error" message={error} />
      {recovery ? (
        <div>
          <label htmlFor="mfa-recovery" className="mb-1.5 block text-small font-medium text-[var(--text-secondary)]">
            {t('auth.mfa.recoveryLabel')}
          </label>
          <input
            id="mfa-recovery"
            autoFocus
            autoComplete="one-time-code"
            spellCheck={false}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            className="h-11 w-full rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-[var(--bg-primary)] px-3.5 font-mono text-[14px] tracking-[0.08em] text-[var(--text-primary)] outline-none focus:border-[var(--border-focus)] focus:shadow-[var(--shadow-focus)]"
          />
        </div>
      ) : (
        <div>
          <label htmlFor="mfa-code" className="mb-2 block text-small font-medium text-[var(--text-secondary)]">
            {t('auth.mfa.codeLabel')}
          </label>
          <CodeInput
            id="mfa-code"
            label={t('auth.mfa.codeLabel')}
            value={code}
            onChange={setCode}
            onComplete={(v) => void verify(v)}
            disabled={busy}
            invalid={Boolean(error)}
            describedBy={error ? 'mfa-error' : undefined}
          />
        </div>
      )}
      <button
        type="submit"
        disabled={busy || code.trim().length < 6}
        aria-busy={busy}
        className="btn-primary h-11 w-full text-[14px]"
      >
        {busy ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
        ) : (
          <>
            <span>{t('auth.mfa.verify')}</span>
            <ArrowRight className="h-4 w-4" aria-hidden />
          </>
        )}
      </button>
      <div className="flex flex-wrap items-center justify-between gap-2 text-small">
        <button
          type="button"
          onClick={() => {
            setRecovery((r) => !r)
            setCode('')
            setError(null)
          }}
          className="font-medium text-[var(--text-link)] hover:underline underline-offset-4"
        >
          {recovery ? t('auth.mfa.useApp') : t('auth.mfa.useRecovery')}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="text-[var(--text-secondary)] hover:underline underline-offset-4"
        >
          {t('auth.mfa.cancel')}
        </button>
      </div>
    </form>
  )
}
