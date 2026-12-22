import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowRight, Building2, Eye, EyeOff, Loader2, Lock, Mail, User } from 'lucide-react'
import { Button, SegmentedControl } from '../../../ui'
import { ChoiceGroup } from '../../../components/StepFrame'
import type { SignupLocale, SignupMarket } from '../../../../shared/signup'
import { signup, type SignupInput } from '../api'
import { startProblem, type SignupField, type SignupProblem } from '../signupErrors'
import { passwordOk } from '../passwordPolicy'
import { pendingFromResponse, savePending, type PendingSignup } from '../signupSession'
import AuthField from './AuthField'
import PasswordRules from './PasswordRules'
import { AnimatedAlert } from './FormAlert'

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

type Values = {
  name: string
  email: string
  company: string
  password: string
  market: SignupMarket
  locale: SignupLocale
  consent: boolean
}

/** Client checks mirroring api/auth/signup.ts startSchema (the server re-validates). */
function validate(v: Values): Partial<Record<SignupField, string>> {
  const e: Partial<Record<SignupField, string>> = {}
  if (!v.name.trim() || v.name.trim().length > 200) e.name = 'auth.signup.errors.name'
  if (!EMAIL.test(v.email.trim())) e.email = 'auth.signup.errors.email'
  if (v.company.trim().length < 2 || v.company.trim().length > 200) e.company = 'auth.signup.errors.company'
  if (!passwordOk(v.password)) e.password = 'auth.signup.errors.password'
  if (!v.consent) e.consent = 'auth.signup.errors.consent'
  return e
}

/**
 * Step 1 of the self-serve trial: who you are and your organisation. On
 * success the pending sign-up is kept for this tab and `onPending` moves on to
 * the e-mail code. Field errors show on blur or submit; server answers map to
 * the field they concern (signupErrors.ts).
 */
export default function SignupForm({ onPending }: { onPending: (p: PendingSignup) => void }) {
  const { t, i18n } = useTranslation()
  const uiZh = i18n.language.startsWith('zh')
  const [v, setV] = useState<Values>({
    name: '',
    email: '',
    company: '',
    password: '',
    market: uiZh ? 'cn' : 'global',
    locale: uiZh ? 'zh' : 'en',
    consent: false,
  })
  const [touched, setTouched] = useState<Partial<Record<SignupField, boolean>>>({})
  const [submitted, setSubmitted] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<SignupProblem | null>(null)

  const errors = validate(v)
  const fieldError = (k: SignupField): string | null => {
    if (problem?.field === k) return t(problem.key, problem.values)
    const key = errors[k]
    return key && (submitted || touched[k]) ? t(key) : null
  }
  const set = <K extends keyof Values>(k: K, val: Values[K]) => {
    setV((prev) => ({ ...prev, [k]: val }))
    if (problem?.field === k) setProblem(null)
  }
  const blur = (k: SignupField) => () => setTouched((prev) => ({ ...prev, [k]: true }))
  const setMarket = (m: SignupMarket) =>
    setV((prev) => ({ ...prev, market: m, locale: m === 'cn' ? 'zh' : prev.locale }))

  async function submit(e: FormEvent) {
    e.preventDefault()
    setSubmitted(true)
    setProblem(null)
    if (Object.keys(errors).length > 0 || busy) return
    setBusy(true)
    const input: SignupInput = {
      name: v.name.trim(),
      email: v.email.trim().toLowerCase(),
      company: v.company.trim(),
      password: v.password,
      market: v.market,
      locale: v.locale,
      consent: true,
    }
    try {
      const pending = pendingFromResponse(input.email, await signup.start(input))
      savePending(pending)
      onPending(pending)
    } catch (err) {
      setProblem(startProblem(err))
      setBusy(false)
    }
  }

  const banner = problem && !problem.field ? t(problem.key, problem.values) : null
  return (
    <form
      onSubmit={(e) => void submit(e)}
      noValidate
      aria-labelledby="signup-title"
      className="space-y-4"
      data-testid="signup-form"
    >
      <AnimatedAlert id="signup-error" message={banner} />
      <AuthField
        id="signup-name"
        icon={User}
        label={t('auth.signup.name')}
        autoComplete="name"
        value={v.name}
        onChange={(e) => set('name', e.target.value)}
        onBlur={blur('name')}
        error={fieldError('name')}
        maxLength={200}
      />
      <AuthField
        id="signup-email"
        type="email"
        icon={Mail}
        label={t('auth.signup.email')}
        autoComplete="email"
        value={v.email}
        placeholder={t('auth.signup.emailPlaceholder')}
        onChange={(e) => set('email', e.target.value)}
        onBlur={blur('email')}
        error={fieldError('email')}
      />
      <AuthField
        id="signup-company"
        icon={Building2}
        label={t('auth.signup.company')}
        autoComplete="organization"
        value={v.company}
        onChange={(e) => set('company', e.target.value)}
        onBlur={blur('company')}
        error={fieldError('company')}
        maxLength={200}
      />
      <div>
        <AuthField
          id="signup-password"
          type={showPassword ? 'text' : 'password'}
          icon={Lock}
          label={t('auth.signup.password')}
          autoComplete="new-password"
          value={v.password}
          onChange={(e) => set('password', e.target.value)}
          onBlur={blur('password')}
          error={fieldError('password')}
          aria-describedby="signup-password-rules"
          trailing={
            <Button
              variant="ghost"
              size="xl"
              onClick={() => setShowPassword((s) => !s)}
              aria-pressed={showPassword}
              aria-label={showPassword ? t('auth.password.hide') : t('auth.password.show')}
              className="w-11 flex-shrink-0 !px-0"
            >
              {showPassword ? <EyeOff className="h-4 w-4" aria-hidden /> : <Eye className="h-4 w-4" aria-hidden />}
            </Button>
          }
        />
        <PasswordRules id="signup-password-rules" password={v.password} />
      </div>

      <div className="space-y-4 pt-1">
        <ChoiceGroup<SignupMarket>
          legend={t('auth.signup.market')}
          name="signup-market"
          columns={2}
          value={v.market}
          onChange={setMarket}
          options={[
            { value: 'global', label: t('auth.signup.markets.global'), hint: t('auth.signup.markets.globalHint') },
            { value: 'cn', label: t('auth.signup.markets.cn'), hint: t('auth.signup.markets.cnHint') },
          ]}
        />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span id="signup-locale-label" className="text-small font-medium text-[var(--text-primary)]">
            {t('auth.signup.locale')}
          </span>
          <SegmentedControl<SignupLocale>
            size="sm"
            value={v.locale}
            onChange={(l) => set('locale', l)}
            aria-label={t('auth.signup.locale')}
            options={[
              { value: 'en', label: 'English' },
              { value: 'zh', label: '简体中文' },
            ]}
          />
        </div>
      </div>

      <div>
        <label className="flex items-start gap-2.5 text-small text-[var(--text-secondary)]">
          <input
            id="signup-consent"
            type="checkbox"
            checked={v.consent}
            onChange={(e) => set('consent', e.target.checked)}
            className="mt-0.5 h-4 w-4 flex-shrink-0 accent-[var(--color-brand)]"
            aria-invalid={fieldError('consent') ? true : undefined}
            aria-describedby={v.market === 'cn' ? 'signup-pipl' : undefined}
            data-testid="signup-consent"
          />
          <span>{v.market === 'cn' ? t('auth.signup.consentCn') : t('auth.signup.consent')}</span>
        </label>
        {v.market === 'cn' && (
          <p
            id="signup-pipl"
            className="mt-2 rounded-[var(--radius-md)] bg-[var(--bg-secondary)] px-3 py-2.5 text-caption text-[var(--text-secondary)]"
            data-testid="signup-pipl"
          >
            {t('auth.signup.pipl')}
          </p>
        )}
        {fieldError('consent') && (
          <p className="mt-1.5 text-caption text-[var(--status-danger)]" role="alert">
            {fieldError('consent')}
          </p>
        )}
      </div>

      <button
        type="submit"
        disabled={busy}
        aria-busy={busy}
        className="btn-primary h-11 w-full text-[14px]"
        data-testid="signup-submit"
      >
        {busy ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
        ) : (
          <>
            <span>{t('auth.signup.submit')}</span>
            <ArrowRight className="h-4 w-4" aria-hidden />
          </>
        )}
      </button>
    </form>
  )
}
