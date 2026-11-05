import { useEffect, useRef, useState, type FormEvent } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Info, Loader2, Smartphone, ShieldCheck } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import AuthField from './AuthField'
import { dur, ease } from '../../../ui/motion'
import { auth as authApi, ApiError, type AuthUser } from '../../../lib/api'
import { PHONE_COUNTRY_CODES, OTP_RULES, formatNational, isValidNationalNumber, phoneDigits, type PhoneCountryCode } from '../../../../shared/phone'

/**
 * China sign-in options: 企业微信 (WeCom), 钉钉 (DingTalk), 飞书 (Feishu) and
 * 手机号 + 短信验证码 (SMS one-time code).
 *
 * The workplace apps are not wired to an identity provider yet (they need app
 * credentials an administrator configures); each button says so inline.
 * Phone + SMS code is live through /api/auth/otp (see PhoneSignIn).
 */

export type CnProvider = 'wecom' | 'dingtalk' | 'feishu'
const PROVIDERS: { id: CnProvider; glyph: string }[] = [
  { id: 'wecom', glyph: '企' },
  { id: 'dingtalk', glyph: '钉' },
  { id: 'feishu', glyph: '飞' },
]

function NotConfigured({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <motion.div
      id={id}
      role="status"
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: 'auto' }}
      exit={{ opacity: 0, height: 0 }}
      transition={{ duration: dur.base, ease: ease.out }}
      className="overflow-hidden"
    >
      <div
        className="mt-2.5 flex items-start gap-2.5 rounded-[10px] px-3.5 py-3 type-small"
        style={{
          background: 'var(--status-info-soft)',
          border: '1px solid var(--status-info-line)',
          color: 'var(--text-secondary)',
        }}
      >
        <Info className="w-4 h-4 mt-0.5 flex-shrink-0" style={{ color: 'var(--status-info)' }} aria-hidden />
        <p>{children}</p>
      </div>
    </motion.div>
  )
}

export function CnProviderButtons() {
  const { t } = useTranslation()
  const [picked, setPicked] = useState<CnProvider | null>(null)
  const noteId = 'cn-idp-note'

  return (
    <div>
      <div className="grid grid-cols-3 gap-2" role="group" aria-label={t('auth.cn.providersAria')}>
        {PROVIDERS.map((p) => {
          const active = picked === p.id
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => setPicked(active ? null : p.id)}
              aria-expanded={active}
              aria-controls={active ? noteId : undefined}
              className="h-11 inline-flex items-center justify-center gap-2 rounded-[10px] px-2 text-[13px] font-medium transition-[border-color,background-color] duration-150 hover:border-[var(--border-strong)] whitespace-nowrap"
              style={{
                background: active ? 'var(--bg-secondary)' : 'var(--bg-primary)',
                border: `1px solid ${active ? 'var(--border-strong)' : 'var(--border-default)'}`,
                color: 'var(--text-primary)',
              }}
            >
              <span
                aria-hidden
                className="w-6 h-6 rounded-[7px] inline-flex items-center justify-center text-[12px] font-semibold flex-shrink-0"
                style={{ background: 'var(--color-brand-soft)', color: 'var(--color-brand-strong)' }}
              >
                {p.glyph}
              </span>
              <span className="truncate">{t(`auth.cn.providers.${p.id}`)}</span>
            </button>
          )
        })}
      </div>
      <AnimatePresence initial={false}>
        {picked && (
          <NotConfigured key={picked} id={noteId}>
            {t('auth.cn.notConfigured', { provider: t(`auth.cn.providers.${picked}`) })}
          </NotConfigured>
        )}
      </AnimatePresence>
    </div>
  )
}

/**
 * 手机号 + 短信验证码 (api/auth/otp.ts). +86 / +852 / +853, the same
 * validation as the server (shared/phone.ts), a 60 s resend countdown, a
 * 5-minute code and a server-side attempt limit. Outside production without
 * an SMS provider the server says so and the code is 000000; in production
 * without a provider it refuses and this form says phone sign-in is off.
 */
export function PhoneSignIn({ onSession, onMfa }: {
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
  const [cooldown, setCooldown] = useState(0)
  const [sent, setSent] = useState<{ masked: string; demo: boolean } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [unavailable, setUnavailable] = useState(false)
  const timer = useRef<number | null>(null)

  useEffect(() => () => { if (timer.current) window.clearInterval(timer.current) }, [])
  const startCooldown = (seconds: number) => {
    setCooldown(seconds)
    if (timer.current) window.clearInterval(timer.current)
    timer.current = window.setInterval(() => {
      setCooldown(c => {
        if (c <= 1) { if (timer.current) window.clearInterval(timer.current); return 0 }
        return c - 1
      })
    }, 1000)
  }

  const valid = isValidNationalNumber(cc, phone)
  const phoneError = touched && phoneDigits(phone).length > 0 && !valid ? t('auth.cn.phone.invalid') : null

  const explain = (e: unknown): string => {
    const body = (e instanceof ApiError ? e.body : null) as { code?: string; attemptsLeft?: number; retryAfter?: number } | null
    switch (body?.code) {
      case 'sms_not_configured': setUnavailable(true); return t('auth.cn.phone.notConfigured')
      case 'phone_invalid': return t('auth.cn.phone.invalid')
      case 'code_invalid': return body.attemptsLeft != null ? t('auth.cn.phone.attemptsLeft', { count: body.attemptsLeft }) : t('auth.cn.phone.codeInvalid')
      case 'too_many_attempts': setCode(''); return t('auth.cn.phone.tooManyAttempts')
      case 'resend_too_soon': if (body.retryAfter) startCooldown(body.retryAfter); return t('auth.cn.phone.tooSoon')
      case 'org_suspended': return t('auth.cn.phone.suspended')
    }
    if (e instanceof ApiError && e.status === 429) return t('auth.cn.phone.rateLimited')
    return t('auth.cn.phone.failed')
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
      if ('mfaRequired' in r && r.mfaRequired) { onMfa(r.tempToken); return }
      if ('token' in r) await onSession(r.token, r.user)
    } catch (err) {
      setError(explain(err))
    } finally {
      setVerifying(false)
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4" aria-describedby="sms-status" data-testid="phone-sign-in">
      <div>
        <label htmlFor="cn-phone" className="block type-small font-medium mb-1.5" style={{ color: 'var(--text-primary)' }}>{t('auth.cn.phone.label')}</label>
        <div className="flex gap-2">
          <select
            id="cn-cc"
            aria-label={t('auth.cn.phone.countryCode')}
            value={cc}
            onChange={(e) => { setCc(e.target.value as PhoneCountryCode); setSent(null) }}
            className="h-11 rounded-[10px] px-2.5 text-[14px] flex-shrink-0"
            style={{ background: 'var(--bg-primary)', border: '1px solid var(--border-default)', color: 'var(--text-primary)' }}
          >
            {PHONE_COUNTRY_CODES.map(c => <option key={c} value={c}>{t(`auth.cn.phone.codes.${c}`)}</option>)}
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
            {sending ? t('auth.cn.phone.sending') : cooldown > 0 ? t('auth.cn.phone.resendIn', { count: cooldown }) : sent ? t('auth.cn.phone.resend') : t('auth.cn.phone.sendCode')}
          </button>
        }
      />
      <div id="sms-status" role="status" aria-live="polite">
        {error ? (
          <div className="flex items-start gap-2.5 rounded-[10px] px-3.5 py-3 type-small" role="alert"
            style={{ background: 'var(--status-danger-soft)', border: '1px solid var(--status-danger-line)', color: 'var(--status-danger)' }}>
            <Info className="w-4 h-4 mt-0.5 flex-shrink-0" aria-hidden />
            <p>{error}</p>
          </div>
        ) : sent ? (
          <div className="flex items-start gap-2.5 rounded-[10px] px-3.5 py-3 type-small"
            style={{ background: 'var(--status-info-soft)', border: '1px solid var(--status-info-line)', color: 'var(--text-secondary)' }}>
            <Smartphone className="w-4 h-4 mt-0.5 flex-shrink-0" style={{ color: 'var(--status-info)' }} aria-hidden />
            <p>
              {t('auth.cn.phone.codeSent', { phone: sent.masked })}
              {sent.demo && <><br /><span data-testid="otp-demo-hint">{t('auth.cn.phone.demoCode')}</span></>}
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
