import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { isPublicDemo, useAuth } from '../../lib/session'
import { onHttpEvent } from '../../lib/http/client'
import TrialBanner from './TrialBanner'
import ReadOnlyDialog from './ReadOnlyDialog'
import { readFlag, writeFlag } from './sessionFlags'
import { trialBannerState } from './trial'

/**
 * Everything the trial puts in the app shell, mounted once by the app inside
 * <AppShell>:
 *   • the trial banner, published through `slot` (the app passes its
 *     <ShellBanner id="trial"> so features never import the shell);
 *   • the read-only dialog, the first time in a session that the HTTP client
 *     reports a write refused with 402 `trial_expired`.
 * The calm banner can be dismissed for the rest of the session; it comes
 * back when the day count changes, and the urgent / expired banners stay.
 */
export default function TrialNotices({ slot }: { slot: (banner: ReactNode) => ReactNode }) {
  const { user } = useAuth()
  // The public demo has its own banner and dialog (DemoNotices); it is never on a trial.
  const state = isPublicDemo(user) ? null : trialBannerState(user?.subscription)
  const [dismissedAt, setDismissedAt] = useState(() => readFlag('bannerDismissed'))
  const [readOnlyOpen, setReadOnlyOpen] = useState(false)

  useEffect(
    () =>
      onHttpEvent('trial_expired', () => {
        if (readFlag('readOnlyShown')) return
        writeFlag('readOnlyShown', '1')
        setReadOnlyOpen(true)
      }),
    [],
  )

  const dismissKey = state?.kind === 'trial' ? String(state.daysLeft) : null
  const dismiss = useCallback(() => {
    if (!dismissKey) return
    writeFlag('bannerDismissed', dismissKey)
    setDismissedAt(dismissKey)
  }, [dismissKey])

  const hidden = state?.kind === 'trial' && !state.urgent && dismissedAt === dismissKey
  return (
    <>
      {state && !hidden && slot(<TrialBanner state={state} onDismiss={dismiss} />)}
      <ReadOnlyDialog open={readOnlyOpen} onClose={() => setReadOnlyOpen(false)} />
    </>
  )
}
