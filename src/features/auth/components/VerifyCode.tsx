import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowRight, Loader2, RotateCw } from 'lucide-react'
import { SIGNUP_RULES } from '../../../../shared/signup'
import { Button, clock, CodeInput, useCountdown } from '../../../ui'
import type { AuthUser } from '../../../lib/api/auth'
import { signup } from '../api'
import { verifyProblem, type SignupProblem } from '../signupErrors'
import { pendingFromResponse, savePending, type PendingSignup } from '../signupSession'
import { AnimatedAlert } from './FormAlert'

/**
 * Step 2: the 6-digit e-mail code. Auto-submits on the sixth digit (typed or
 * pasted), shows tries left after a wrong code, counts down to the code's
 * expiry and to the next allowed resend (server `resendIn` / `retryAfter`),
 * and hands the session to `onVerified`. A code that can no longer work
 * (expired sign-up, address taken) calls `onRestart`.
 */
export default function VerifyCode({
  pending,
  onPendingChange,
  onVerified,
  onRestart,
}: {
  pending: PendingSignup
  onPendingChange: (p: PendingSignup) => void
  onVerified: (token: string, user: AuthUser) => Promise<void>
  onRestart: (reasonKey: string) => void
}) {
  const { t } = useTranslation()
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [resending, setResending] = useState(false)
  const [problem, setProblem] = useState<SignupProblem | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [resendBlocked, setResendBlocked] = useState(false)
  const [burned, setBurned] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const expiresIn = useCountdown(pending.expiresAt)
  const resendIn = useCountdown(pending.resendAt)
  const expired = expiresIn <= 0 || burned

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  async function verify(value: string) {
    if (busy || expired || value.length !== SIGNUP_RULES.codeLength) return
    setBusy(true)
    setProblem(null)
    setNotice(null)
    try {
      const res = await signup.verify(pending.verificationId, value)
      await onVerified(res.token, res.user)
    } catch (err) {
      const p = verifyProblem(err)
      if (p.restart) {
        onRestart(p.key)
        return
      }
      if (p.attemptsLeft === 0) setBurned(true)
      setProblem(p)
      setCode('')
      setBusy(false)
      window.requestAnimationFrame(() => inputRef.current?.focus())
    }
  }

  async function resend() {
    if (resending || resendIn > 0 || resendBlocked) return
    setResending(true)
    setProblem(null)
    setNotice(null)
    try {
      const next = pendingFromResponse(pending.email, await signup.resend(pending.verificationId))
      savePending(next)
      onPendingChange(next)
      setBurned(false)
      setCode('')
      setNotice(t('auth.verify.resent', { email: pending.email }))
      inputRef.current?.focus()
    } catch (err) {
      const p = verifyProblem(err)
      if (p.restart) {
        onRestart(p.key)
        return
      }
      if (p.retryAfter) onPendingChange({ ...pending, resendAt: Date.now() + p.retryAfter * 1000 })
      if (p.key === 'auth.verify.errors.resendLimit') setResendBlocked(true)
      setProblem(p)
    } finally {
      setResending(false)
    }
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    void verify(code)
  }
  const message = problem
    ? t(problem.key, problem.values)
    : expired && !burned
      ? t('auth.verify.errors.codeExpired')
      : null

  return (
    <form onSubmit={submit} noValidate className="space-y-5" aria-labelledby="verify-title" data-testid="verify-form">
      <div>
        <label htmlFor="signup-code" className="mb-2 block text-small font-medium text-[var(--text-secondary)]">
          {t('auth.verify.codeLabel')}
        </label>
        <CodeInput
          ref={inputRef}
          id="signup-code"
          label={t('auth.verify.codeAria', { count: SIGNUP_RULES.codeLength })}
          value={code}
          onChange={(v) => {
            setCode(v)
            if (problem && !burned) setProblem(null)
          }}
          onComplete={(v) => void verify(v)}
          disabled={busy || expired}
          invalid={Boolean(problem) && !burned}
          describedBy="verify-status"
        />
        <p
          id="verify-status"
          className="mt-2 flex flex-wrap justify-between gap-2 text-caption text-[var(--text-tertiary)]"
          aria-live="polite"
        >
          <span className="tabular-nums">
            {expired ? t('auth.verify.expiredShort') : t('auth.verify.expiresIn', { time: clock(expiresIn) })}
          </span>
          {pending.demo && <span data-testid="signup-demo-hint">{t('auth.verify.demoHint')}</span>}
        </p>
      </div>

      <AnimatedAlert id="verify-error" message={message} />
      <AnimatedAlert message={notice} tone="success" />

      <button
        type="submit"
        disabled={busy || expired || code.length !== SIGNUP_RULES.codeLength}
        aria-busy={busy}
        className="btn-primary h-11 w-full text-[14px]"
        data-testid="verify-submit"
      >
        {busy ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
        ) : (
          <>
            <span>{t('auth.verify.submit')}</span>
            <ArrowRight className="h-4 w-4" aria-hidden />
          </>
        )}
      </button>

      <div className="flex flex-wrap items-center justify-between gap-2 text-small">
        <span className="text-[var(--text-tertiary)]">{t('auth.verify.noCode')}</span>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => void resend()}
          loading={resending}
          disabled={resendIn > 0 || resendBlocked}
          icon={<RotateCw className="h-3.5 w-3.5" aria-hidden />}
          className="tabular-nums"
          data-testid="verify-resend"
        >
          {resendIn > 0 ? t('auth.verify.resendIn', { time: clock(resendIn) }) : t('auth.verify.resend')}
        </Button>
      </div>
    </form>
  )
}
