import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowLeft, Smartphone } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import { useAuth } from '../../lib/session'
import { SSO_FAILURE_PARAM } from '../../lib/session/ssoHandoff'
import { auth as authApi, type AuthUser } from '../../lib/api/auth'
import { ApiError, errorMessage } from '../../lib/http/client'
import { dur, ease } from '../../ui/motion'
import AuthShell from './components/AuthShell'
import { AnimatedAlert } from './components/FormAlert'
import AuthHeading from './components/AuthHeading'
import EmailSignIn from './components/EmailSignIn'
import MfaStep from './components/MfaStep'
import MethodTabs from './components/MethodTabs'
import { methodPanelId, type SignInMethod } from './signInMethod'
import NewHere from './components/NewHere'
import DemoExplore from './components/DemoExplore'
import PhoneSignIn from './components/PhoneSignIn'
import { usePublicDemo, useSignInProviders } from './queries'

const panel = {
  initial: { opacity: 0, y: 6 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -4 },
  transition: { duration: dur.fast, ease: ease.out },
}

/**
 * /login — every way into Nexus on one page: enterprise SSO (WorkOS), e-mail
 * and password (with SSO discovery by domain), mobile + SMS code when the
 * deployment can send codes (a tab in Chinese, a secondary action otherwise;
 * GET /api/auth/providers) and the two-factor step-up. Newcomers start a free
 * trial; invited colleagues use their invitation e-mail. When the deployment
 * has a public demo (GET /api/auth/demo), anyone may explore it read-only as
 * one of its personas, with one click and no password.
 */
const SSO_REASONS = ['invalid', 'deactivated', 'suspended', 'failed'] as const

/** The notice for /login?sso=<reason> after a refused SSO hand-off (lib/session/ssoHandoff). */
function ssoNotice(reason: string | null, t: TFunction): string | null {
  const known = SSO_REASONS.find((r) => r === reason)
  return known ? t(`auth.login.ssoFailed.${known}`) : null
}

export default function Login() {
  const { t, i18n } = useTranslation()
  const { signInWithToken } = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const isZh = i18n.language.startsWith('zh')
  const providers = useSignInProviders()
  const demo = usePublicDemo()
  const [method, setMethod] = useState<SignInMethod>('email')
  const [mfaToken, setMfaToken] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  // Why the user is here: the session ended (refresh refused, e.g. 401
  // reauth_required after 30 days) or they signed out of every device.
  const [notice, setNotice] = useState<string | null>(() =>
    params.get('expired') === '1'
      ? t('auth.login.sessionExpired')
      : params.get('signedOut') === 'all'
        ? t('auth.login.signedOutEverywhere')
        : ssoNotice(params.get(SSO_FAILURE_PARAM), t),
  )
  const [busy, setBusy] = useState(false)
  const [demoId, setDemoId] = useState<string | null>(null)
  const phone = method === 'phone' && providers.phone
  const tabs = isZh && providers.phone

  async function finish(token: string, user: AuthUser) {
    await signInWithToken(token, user)
    void navigate(user.homeRoute || '/', { replace: true })
  }

  async function passwordSignIn(email: string, password: string) {
    setError(null)
    setNotice(null)
    setBusy(true)
    try {
      const res = await authApi.login(email, password)
      if ('mfaRequired' in res && res.mfaRequired) {
        setMfaToken(res.tempToken)
        return
      }
      await finish(res.token, res.user)
    } catch (e) {
      setError(
        e instanceof ApiError && e.code === 'tenant_suspended'
          ? t('auth.login.suspended')
          : errorMessage(e) || t('auth.login.signInFailed'),
      )
    } finally {
      setBusy(false)
    }
  }

  /** One click: a read-only demo session for this persona (POST /api/auth/demo). */
  async function demoSignIn(userId: string) {
    setError(null)
    setNotice(null)
    setDemoId(userId)
    try {
      const res = await authApi.demoSignIn(userId)
      await finish(res.token, res.user)
    } catch (e) {
      setError(errorMessage(e) || t('auth.demo.failed'))
    } finally {
      setDemoId(null)
    }
  }

  if (mfaToken) {
    return (
      <AuthShell>
        <div className="space-y-6">
          <AuthHeading id="form-title" title={t('auth.mfa.title')}>
            {t('auth.mfa.subtitle')}
          </AuthHeading>
          <MfaStep
            tempToken={mfaToken}
            onSession={finish}
            onCancel={() => {
              setMfaToken(null)
              setError(null)
            }}
          />
        </div>
      </AuthShell>
    )
  }

  return (
    <AuthShell>
      <div className="space-y-6">
        <AuthHeading id="form-title" title={t('auth.login.heading')}>
          {t('auth.login.subtitle')}
        </AuthHeading>

        <AnimatedAlert id="login-notice" tone="info" message={notice} />

        {tabs && (
          <MethodTabs
            value={method}
            onChange={(m) => {
              setMethod(m)
              setError(null)
            }}
          />
        )}

        <AnimatePresence mode="wait" initial={false}>
          {phone ? (
            <motion.div
              key="phone"
              {...panel}
              className="space-y-4"
              {...(tabs ? { id: methodPanelId('phone'), role: 'tabpanel' } : {})}
            >
              <PhoneSignIn
                onMfa={(tempToken) => {
                  setError(null)
                  setMfaToken(tempToken)
                }}
                onSession={finish}
              />
              {!isZh && (
                <button
                  type="button"
                  onClick={() => setMethod('email')}
                  className="inline-flex h-10 items-center gap-1.5 rounded-[var(--radius-md)] text-small text-[var(--text-secondary)] hover:underline underline-offset-4"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden />
                  {t('auth.cn.backToEmail')}
                </button>
              )}
            </motion.div>
          ) : (
            <motion.div
              key="email"
              {...panel}
              className="space-y-4"
              {...(tabs ? { id: methodPanelId('email'), role: 'tabpanel' } : {})}
            >
              <EmailSignIn
                initialEmail={params.get('email') ?? ''}
                error={error}
                busy={busy}
                onSubmit={(e, p) => void passwordSignIn(e, p)}
              />
              {providers.phone && !isZh && (
                <button
                  type="button"
                  onClick={() => {
                    setMethod('phone')
                    setError(null)
                  }}
                  className="btn-secondary h-11 w-full text-[14px]"
                >
                  <Smartphone className="h-4 w-4" aria-hidden />
                  {t('auth.cn.usePhone')}
                </button>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        <NewHere />

        {demo.enabled && (
          <DemoExplore
            personas={demo.personas}
            busyId={demoId}
            disabled={busy || demoId !== null}
            onPick={(p) => void demoSignIn(p.id)}
          />
        )}
      </div>
    </AuthShell>
  )
}
