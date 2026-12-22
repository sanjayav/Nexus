import { useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useAuth } from '../../lib/session'
import SetupChecklistCard from '../../features/onboarding/SetupChecklistCard'
import { isSetupOwner } from '../../features/onboarding/useSetupChecklist'

/**
 * SetupGuide — the sidebar entry to the one setup checklist (/setup).
 * Shown to setup owners (admin.org) until data collection starts or they hide
 * it; not on /setup itself or on the home page, which carries the full block.
 */
const DISMISS_KEY = 'aeiforo_setup_dismissed'
const HIDDEN_ON = new Set(['/setup', '/'])

export default function SetupGuide({ collapsed }: { collapsed: boolean }) {
  const { user } = useAuth()
  const { pathname } = useLocation()
  const owner = isSetupOwner(user)
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem(DISMISS_KEY) === '1'
    } catch {
      return false
    }
  })
  if (!owner || dismissed || HIDDEN_ON.has(pathname)) return null
  const dismiss = () => {
    try {
      localStorage.setItem(DISMISS_KEY, '1')
    } catch {
      /* private mode */
    }
    setDismissed(true)
  }
  return <SetupChecklistCard collapsed={collapsed} onDismiss={collapsed ? undefined : dismiss} />
}
