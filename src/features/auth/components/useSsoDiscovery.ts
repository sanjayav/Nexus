import { useEffect, useState } from 'react'
import { auth as authApi } from '../../../lib/api/auth'

/**
 * Debounced WorkOS discovery: once the e-mail has a domain, ask the API
 * whether that organisation signs in with SSO. Quiet on failure (password
 * sign-in stays available).
 */
export function useSsoDiscovery(email: string): {
  available: boolean
  connectionId: string | null
  dismiss: () => void
} {
  const [found, setFound] = useState<{ email: string; connectionId: string } | null>(null)
  const [dismissedFor, setDismissedFor] = useState<string | null>(null)

  useEffect(() => {
    const at = email.indexOf('@')
    if (at <= 0 || email.length <= at + 2) return
    let alive = true
    const id = window.setTimeout(() => {
      authApi.ssoDiscover(email).then(
        (r) => {
          if (alive) setFound(r.ssoAvailable && r.connectionId ? { email, connectionId: r.connectionId } : null)
        },
        () => {
          if (alive) setFound(null)
        },
      )
    }, 400)
    return () => {
      alive = false
      window.clearTimeout(id)
    }
  }, [email])

  const available = found !== null && found.email === email && dismissedFor !== email
  return { available, connectionId: available ? found.connectionId : null, dismiss: () => setDismissedFor(email) }
}
