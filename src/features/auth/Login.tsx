import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowLeft, Smartphone } from 'lucide-react'
import { Button } from '../../ui'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import { useAuth } from '../../lib/session'
import { SSO_FAILURE_PARAM } from '../../lib/session/ssoHandoff'
import { auth as authApi, type AuthUser } from '../../lib/api/auth'
import { ApiError, errorMessage } from '../../lib/http/client'
import { dur, ease } from '../../ui/motion'
import { successHold } from './successHold'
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
 * Moving between the steps of signing in (credentials → two-step code): the
 * next step arrives from the right and the previous one leaves to the left;
 * going back reverses it. `custom` is the direction of travel (1 forward).
 */
const step = {
  initial: (d: number) => ({ opacity: 0, x: 20 * d, filter: 'blur(4px)' }),
  animate: { opacity: 1, x: 0, filter: 'blur(0px)', transition: { duration: 0.28, ease: [0.22, 1, 0.36, 1] } },
  exit: (d: number) => ({
    opacity: 0,
    x: -20 * d,
    filter: 'blur(4px)',
    transition: { duration: dur.fast, ease: ease.out },
  }),
} as const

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
  const [done, setDone] = useState(false)
  // The first paint staggers in (CSS); later step changes slide as one piece.
  const [arriving, setArriving] = useState(true)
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
        setArriving(false)
        setMfaToken(res.tempToken)
        return
      }
      setDone(true)
      await successHold()
      await finish(res.token, res.user)
    } catch (e) {
      setError(
        e instanceof ApiError && e.code === 'tenant_suspended'
          ? t('auth.login.suspended')
          : errorMessage(e) || t('auth.login.signInFailed'),
      )
    } finally {
      setBusy(false)
      setDone(false)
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

  return (
    <AuthShell tagline={false}>
      <AnimatePresence mode="wait" initial={false} custom={mfaToken ? 1 : -1}>
        {mfaToken ? (
          <motion.div
            key="mfa"
            className="space-y-6"
            variants={step}
            custom={1}
            initial="initial"
            animate="animate"
            exit="exit"
          >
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
          </motion.div>
        ) : (
          <motion.div
            key="signin"
            className={`space-y-6 ${arriving ? 'auth-stagger' : ''}`}
            variants={step}
            custom={-1}
            initial="initial"
            animate="animate"
            exit="exit"
          >
            <AuthHeading id="form-title" title={t('auth.login.heading')}>
              {t('auth.shell.tagline')}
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
                      setArriving(false)
                      setMfaToken(tempToken)
                    }}
                    onSession={finish}
                  />
                  {!isZh && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="lg"
                      fullWidth
                      onClick={() => setMethod('email')}
                      icon={<ArrowLeft className="h-4 w-4" aria-hidden />}
                    >
                      {t('auth.cn.backToEmail')}
                    </Button>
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
                    state={done ? 'success' : busy ? 'loading' : 'idle'}
                    onSubmit={(e, p) => void passwordSignIn(e, p)}
                  />
                  {providers.phone && !isZh && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="lg"
                      fullWidth
                      onClick={() => {
                        setMethod('phone')
                        setError(null)
                      }}
                      icon={<Smartphone className="h-4 w-4" aria-hidden />}
                    >
                      {t('auth.cn.usePhone')}
                    </Button>
                  )}
                </motion.div>
              )}
            </AnimatePresence>

            <NewHere>
              {demo.enabled && (
                <DemoExplore
                  personas={demo.personas}
                  busyId={demoId}
                  disabled={busy || demoId !== null}
                  onPick={(p) => void demoSignIn(p.id)}
                />
              )}
            </NewHere>
          </motion.div>
        )}
      </AnimatePresence>
    </AuthShell>
  )
}
