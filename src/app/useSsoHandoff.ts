import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { AuthUser } from '../lib/api/auth'
import {
  SSO_FAILURE_PARAM,
  captureSsoCode,
  claimSsoCode,
  exchangeSsoCode,
  ssoFailureReason,
} from '../lib/session/ssoHandoff'

/**
 * Completes an enterprise SSO sign-in when the app opens on "/?sso_code=…"
 * (lib/session/ssoHandoff). The code leaves the address bar during the first
 * render; the exchange runs once. Success starts the session like a password
 * sign-in and lands on the user's home; a refusal lands on /login?sso=<reason>.
 * Returns true while the exchange is in flight.
 */
export function useSsoHandoff(signInWithToken: (token: string, user?: AuthUser) => Promise<void>): boolean {
  const navigate = useNavigate()
  const [pending, setPending] = useState(() => captureSsoCode())

  useEffect(() => {
    const code = claimSsoCode()
    if (!code) return
    exchangeSsoCode(code)
      .then(async (res) => {
        await signInWithToken(res.token, res.user)
        setPending(false)
        void navigate(res.user.homeRoute || '/', { replace: true })
      })
      .catch((err: unknown) => {
        setPending(false)
        void navigate(`/login?${SSO_FAILURE_PARAM}=${ssoFailureReason(err)}`, { replace: true })
      })
  }, [navigate, signInWithToken])

  return pending
}
