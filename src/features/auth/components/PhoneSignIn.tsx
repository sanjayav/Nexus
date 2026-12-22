import { useState, type FormEvent } from 'react'
import { Info, Loader2, Smartphone, ShieldCheck } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import AuthField from './AuthField'
import { auth as authApi, type AuthUser } from '../../../lib/api/auth'
import { ApiError } from '../../../lib/http/client'
import {
  PHONE_COUNTRY_CODES,
  OTP_RULES,
  formatNational,
  isValidNationalNumber,
  phoneDigits,
  type PhoneCountryCode,
} from '../../../../shared/phone'
import { useCountdown } from '../../../ui'

/**
 * 手机号 + 短信验证码 (api/auth/otp.ts). +86 / +852 / +853, the same
 * validation as the server (shared/phone.ts), a 60 s resend countdown, a
 * 5-minute code and a server-side attempt limit. Outside production without
 * an SMS provider the server says so and the code is 000000. The sign-in page
 * renders this form only when GET /api/auth/providers reports `phone`.
 */
export default function PhoneSignIn({
  onSession,
  onMfa,
}: {
  onSession: (token: string, user: AuthUser) => void | Promise<void>
  onMfa: (tempToken: string) => void
}) {
  const { t } = useTranslation()
  const [cc, setCc] = useState<PhoneCountryCode>('+86')
  const [phone, setPhone] = useState('')
  const [code, setCode] = useState('')
  const [touched, setTouched] = useState(false)
  const [sending, setSending] = useState(false)
  const [verifying, setVerifying] = useState(false)
  const [cooldownUntil, setCooldownUntil] = useState<number | null>(null)
  const cooldown = useCountdown(cooldownUntil)
  const [sent, setSent] = useState<{ masked: string; demo: boolean } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [unavailable, setUnavailable] = useState(false)
  const startCooldown = (seconds: number) => setCooldownUntil(Date.now() + seconds * 1000)

  const valid = isValidNationalNumber(cc, phone)
  const phoneError = touched && phoneDigits(phone).length > 0 && !valid ? t('auth.cn.phone.invalid') : null

  /** Every code api/auth/otp.ts answers with → localised copy (and the side effect it implies). */
  const explain = (e: unknown): string => {
    if (!(e instanceof ApiError)) return t('auth.cn.phone.failed')
    const attemptsLeft = typeof e.details.attemptsLeft === 'number' ? e.details.attemptsLeft : null
    const retryAfter = typeof e.details.retryAfter === 'number' ? e.details.retryAfter : null
    switch (e.code) {
      case 'sms_not_configured':
        setUnavailable(true)
        return t('auth.cn.phone.notConfigured')
      case 'phone_invalid':
        return t('auth.cn.phone.invalid')
      case 'code_invalid':
        return attemptsLeft != null
          ? t('auth.cn.phone.attemptsLeft', { count: attemptsLeft })
          : t('auth.cn.phone.codeInvalid')
      case 'too_many_attempts':
        setCode('')
        return t('auth.cn.phone.tooManyAttempts')
      case 'resend_too_soon':
        if (retryAfter) startCooldown(retryAfter)
        return t('auth.cn.phone.tooSoon')
      case 'org_suspended':
      case 'tenant_suspended':
        return t('auth.cn.phone.suspended')
      case 'send_failed':
        return t('auth.cn.phone.sendFailed')
      default:
        return e.status === 429 ? t('auth.cn.phone.rateLimited') : t('auth.cn.phone.failed')
    }
  }

  const requestCode = async () => {
    setTouched(true)
    setError(null)
    if (!valid || cooldown > 0 || sending) return
    setSending(true)
    try {
      const r = await authApi.otpSend(cc, phoneDigits(phone))
      setSent({ masked: r.maskedPhone, demo: r.demo })
      startCooldown(r.resendIn || OTP_RULES.resendSeconds)
    } catch (e) {
      setError(explain(e))
    } finally {
      setSending(false)
    }
  }

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setTouched(true)
    setError(null)
    if (!valid || code.length !== OTP_RULES.codeLength) return
    setVerifying(true)
    try {
      const r = await authApi.otpVerify(cc, phoneDigits(phone), code)
      if ('mfaRequired' in r && r.mfaRequired) {
        onMfa(r.tempToken)
        return
      }
      if ('token' in r) await onSession(r.token, r.user)
    } catch (err) {
      setError(explain(err))
    } finally {
      setVerifying(false)
    }
  }

  return (
    <form
      onSubmit={onSubmit}
      noValidate
      className="space-y-4"
      aria-describedby="sms-status"
      data-testid="phone-sign-in"
    >
      <div>
        <label
          htmlFor="cn-phone"
          className="block type-small font-medium mb-1.5"
          style={{ color: 'var(--text-primary)' }}
        >
          {t('auth.cn.phone.label')}
        </label>
        <div className="flex gap-2">
          <select
            id="cn-cc"
            aria-label={t('auth.cn.phone.countryCode')}
            value={cc}
            onChange={(e) => {
              setCc(e.target.value as PhoneCountryCode)
              setSent(null)
            }}
            className="h-11 rounded-[10px] px-2.5 text-[14px] flex-shrink-0"
            style={{
              background: 'var(--bg-primary)',
              border: '1px solid var(--border-default)',
              color: 'var(--text-primary)',
            }}
          >
            {PHONE_COUNTRY_CODES.map((c) => (
              <option key={c} value={c}>
                {t(`auth.cn.phone.codes.${c}`)}
              </option>
            ))}
          </select>
          <div className="flex-1 min-w-0">
            <AuthField
              id="cn-phone"
              type="tel"
              inputMode="numeric"
              autoComplete="tel-national"
              maxLength={cc === '+86' ? 13 : 9}
              label={<span className="sr-only">{t('auth.cn.phone.label')}</span>}
              placeholder={cc === '+86' ? t('auth.cn.phone.placeholder') : t('auth.cn.phone.placeholderShort')}
              value={phone}
              onChange={(e) => setPhone(formatNational(cc, e.target.value))}
              onBlur={() => setTouched(true)}
              error={phoneError}
            />
          </div>
        </div>
      </div>
      <AuthField
        id="cn-code"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={OTP_RULES.codeLength}
        label={t('auth.cn.phone.codeLabel')}
        icon={ShieldCheck}
        placeholder={t('auth.cn.phone.codePlaceholder')}
        value={code}
        onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
        className="tracking-[0.2em] tabular-nums"
        trailing={
          <button
            type="button"
            onClick={requestCode}
            disabled={sending || cooldown > 0 || unavailable}
            aria-live="polite"
            className="btn-secondary h-11 px-3.5 text-[13px] whitespace-nowrap flex-shrink-0 tabular-nums"
          >
            {sending
              ? t('auth.cn.phone.sending')
              : cooldown > 0
                ? t('auth.cn.phone.resendIn', { count: cooldown })
                : sent
                  ? t('auth.cn.phone.resend')
                  : t('auth.cn.phone.sendCode')}
          </button>
        }
      />
      <div id="sms-status" role="status" aria-live="polite">
        {error ? (
          <div
            className="flex items-start gap-2.5 rounded-[10px] px-3.5 py-3 type-small"
            role="alert"
            style={{
              background: 'var(--status-danger-soft)',
              border: '1px solid var(--status-danger-line)',
              color: 'var(--status-danger)',
            }}
          >
            <Info className="w-4 h-4 mt-0.5 flex-shrink-0" aria-hidden />
            <p>{error}</p>
          </div>
        ) : sent ? (
          <div
            className="flex items-start gap-2.5 rounded-[10px] px-3.5 py-3 type-small"
            style={{
              background: 'var(--status-info-soft)',
              border: '1px solid var(--status-info-line)',
              color: 'var(--text-secondary)',
            }}
          >
            <Smartphone className="w-4 h-4 mt-0.5 flex-shrink-0" style={{ color: 'var(--status-info)' }} aria-hidden />
            <p>
              {t('auth.cn.phone.codeSent', { phone: sent.masked })}
              {sent.demo && (
                <>
                  <br />
                  <span data-testid="otp-demo-hint">{t('auth.cn.phone.demoCode')}</span>
                </>
              )}
            </p>
          </div>
        ) : null}
      </div>
      <button
        type="submit"
        disabled={verifying || unavailable || !valid || code.length !== OTP_RULES.codeLength}
        aria-busy={verifying}
        className="btn-primary w-full justify-center h-11 text-[14px]"
      >
        {verifying ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : t('auth.cn.phone.submit')}
      </button>
    </form>
  )
}
