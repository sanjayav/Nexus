import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ArrowRight, Building2, Loader2, Lock, Mail, User } from 'lucide-react'
import AuthShell from './components/AuthShell'
import AuthField from './components/AuthField'
import AuthHeading from './components/AuthHeading'
import PasswordRules from './components/PasswordRules'
import { AnimatedAlert } from './components/FormAlert'
import { passwordOk } from './passwordPolicy'
import { useAuth } from '../../lib/session'
import { auth as authApi } from '../../lib/api/auth'
import type { InvitationLookup } from '../../lib/api/tenancy'
import { ApiError } from '../../lib/http/client'
import { hasPermission } from '../../lib/rbac'
import { useFmt } from '../../lib/fmt'
import { ButtonLink } from '../../ui'

/**
 * /register?token=… — accept an invitation. Shows what the invitation is for
 * (organisation, role, unit), takes a name and a password plus consent, and
 * signs the new account in. Admins land on /setup; everyone else on their
 * home. Invalid, expired, revoked and used links each get their own state.
 */
type View = 'loading' | 'form' | 'invalid' | 'expired' | 'revoked' | 'accepted' | 'suspended' | 'error'

export default function AcceptInvite() {
  const { t, i18n } = useTranslation()
  const f = useFmt()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const token = params.get('token') ?? ''
  const { user, logout, acceptInvite } = useAuth()
  const [view, setView] = useState<View>('loading')
  const [inv, setInv] = useState<InvitationLookup | null>(null)
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [consent, setConsent] = useState(false)
  const [touched, setTouched] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const zh = i18n.language.startsWith('zh')

  useEffect(() => {
    let alive = true
    if (!/^[a-f0-9]{64}$/.test(token)) {
      setView('invalid')
      return
    }
    authApi.lookupInvite(token).then(
      (r) => {
        if (!alive) return
        setInv(r)
        setName(r.name ?? '')
        // A Chinese-market organisation reads the invitation in Chinese unless the visitor chose otherwise.
        if ((r.locale === 'zh' || r.market === 'cn') && !localStorage.getItem('aeiforo_lng'))
          void i18n.changeLanguage('zh')
        setView(r.status === 'pending' ? 'form' : r.status)
      },
      (e: unknown) => {
        if (alive) setView(e instanceof ApiError && e.status === 404 ? 'invalid' : 'error')
      },
    )
    return () => {
      alive = false
    }
  }, [token, i18n])

  const errs = {
    name: !name.trim() ? t('invite.accept.nameRequired') : null,
    password: passwordOk(password) ? null : t('invite.accept.passwordShort'),
    confirm: confirm !== password ? t('invite.accept.mismatch') : null,
    consent: !consent ? t('invite.accept.consentRequired') : null,
  }
  const invalid = Object.values(errs).some(Boolean)

  async function submit(ev: FormEvent) {
    ev.preventDefault()
    setTouched(true)
    setError(null)
    if (invalid) return
    setBusy(true)
    try {
      const u = await acceptInvite({ token, name: name.trim(), password, consent: true, locale: zh ? 'zh' : 'en' })
      void navigate(hasPermission(u.permissions ?? [], 'admin.org') ? '/setup' : u.homeRoute || '/', { replace: true })
    } catch (e) {
      const code = e instanceof ApiError ? e.code : undefined
      if (code === 'expired' || code === 'revoked' || code === 'accepted') setView(code)
      else if (code === 'email_taken') setError(t('invite.accept.emailTaken'))
      else if (code === 'tenant_suspended') setView('suspended')
      else setError(t('invite.accept.failed'))
    } finally {
      setBusy(false)
    }
  }

  const orgName = inv ? (zh && inv.orgNameZh ? inv.orgNameZh : inv.orgName) : ''
  const roleName = inv ? (zh && inv.roleNameZh ? inv.roleNameZh : (inv.roleName ?? '')) : ''

  // Someone else is signed in on this browser: accepting would mix sessions.
  if (user && view === 'form' && inv && user.email.toLowerCase() !== inv.email.toLowerCase()) {
    return (
      <AuthShell>
        <div className="space-y-5 py-4">
          <AuthHeading title={t('invite.accept.signedInTitle', { email: user.email })}>
            {t('invite.accept.signedInBody', { invited: inv.email })}
          </AuthHeading>
          <button type="button" className="btn-primary h-11 w-full" onClick={logout}>
            {t('invite.accept.signOut')}
          </button>
        </div>
      </AuthShell>
    )
  }

  return (
    <AuthShell>
      {view === 'loading' && (
        <div className="flex items-center gap-2 py-10 text-[var(--text-secondary)]" role="status">
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
          <span className="type-body">{t('invite.accept.loading')}</span>
        </div>
      )}
      {view !== 'loading' && view !== 'form' && (
        <div className="space-y-5 py-4">
          <AuthHeading title={t(`invite.accept.states.${view}.title`)}>
            {t(`invite.accept.states.${view}.body`)}
          </AuthHeading>
          <ButtonLink to="/login" variant="primary" size="xl" fullWidth>
            {t('invite.accept.signIn')}
          </ButtonLink>
          {view === 'invalid' && (
            <p className="text-small text-[var(--text-secondary)]">
              {t('auth.invite.noInvitation')}{' '}
              <Link to="/signup" className="font-medium text-[var(--text-link)] hover:underline underline-offset-4">
                {t('auth.invite.startTrial')}
              </Link>
            </p>
          )}
        </div>
      )}
      {view === 'form' && inv && (
        <div className="space-y-6">
          <AuthHeading
            id="form-title"
            kicker={<p className="kicker">{t('invite.accept.kicker')}</p>}
            title={t('invite.accept.title', { org: orgName })}
          >
            {t('invite.accept.subtitle', { role: roleName })}
          </AuthHeading>
          <dl className="surface-muted grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 rounded-[var(--radius-xl)] px-4 py-3 text-small">
            <dt className="inline-flex items-center gap-1.5 text-[var(--text-tertiary)]">
              <Building2 className="h-3.5 w-3.5" aria-hidden />
              {t('invite.accept.org')}
            </dt>
            <dd className="text-[var(--text-primary)]">{orgName}</dd>
            <dt className="text-[var(--text-tertiary)]">{t('invite.accept.role')}</dt>
            <dd className="text-[var(--text-primary)]">{roleName}</dd>
            <dt className="text-[var(--text-tertiary)]">{t('invite.accept.scope')}</dt>
            <dd className="text-[var(--text-primary)]">{inv.entityName ?? t('invite.scopeAll')}</dd>
            <dt className="text-[var(--text-tertiary)]">{t('invite.accept.expires')}</dt>
            <dd className="text-[var(--text-primary)]">{f.date(inv.expiresAt)}</dd>
          </dl>
          <AnimatedAlert message={error} />
          <form onSubmit={(e) => void submit(e)} noValidate aria-labelledby="form-title" className="space-y-4">
            <AuthField
              id="invite-email"
              type="email"
              icon={Mail}
              label={t('invite.accept.email')}
              value={inv.email}
              readOnly
              disabled
            />
            <AuthField
              id="invite-name"
              type="text"
              icon={User}
              label={t('invite.accept.name')}
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoComplete="name"
              error={touched ? errs.name : null}
            />
            <div>
              <AuthField
                id="invite-password"
                type="password"
                icon={Lock}
                label={t('invite.accept.password')}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="new-password"
                error={touched ? errs.password : null}
                aria-describedby="invite-password-rules"
              />
              <PasswordRules id="invite-password-rules" password={password} />
            </div>
            <AuthField
              id="invite-confirm"
              type="password"
              icon={Lock}
              label={t('invite.accept.confirm')}
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              autoComplete="new-password"
              error={touched ? errs.confirm : null}
            />
            <div>
              <label className="flex items-start gap-2.5 text-small text-[var(--text-secondary)]">
                <input
                  id="invite-consent"
                  type="checkbox"
                  checked={consent}
                  onChange={(e) => setConsent(e.target.checked)}
                  className="mt-0.5 h-4 w-4 flex-shrink-0 accent-[var(--color-brand)]"
                  aria-invalid={touched && !consent ? true : undefined}
                />
                <span>{inv.market === 'cn' ? t('invite.accept.consentCn') : t('invite.accept.consent')}</span>
              </label>
              {touched && errs.consent && (
                <p className="mt-1 text-caption text-[var(--status-danger)]">{errs.consent}</p>
              )}
            </div>
            <button
              type="submit"
              disabled={busy}
              aria-busy={busy}
              className="btn-primary h-11 w-full text-[14px]"
              data-testid="invite-accept"
            >
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              ) : (
                <>
                  <span>{t('invite.accept.submit')}</span>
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
