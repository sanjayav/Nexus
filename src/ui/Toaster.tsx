import { Toaster as Sonner } from 'sonner'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ConfirmHost } from './ConfirmSheet'

/**
 * AppToaster — mounted ONCE (App.tsx). Hosts the sonner toast stack, styled
 * with Nexus tokens (`.nx-toast` in index.css), and the imperative
 * <ConfirmHost/> behind `useConfirm()`.
 *
 * Fire toasts through `notify` from `ui/toast` (`notify.success(…, { undo })`).
 *
 * Toasts sit top-centre on every screen size: bottom-right covered the sticky
 * action bars ("Save and continue", "Submit for review") for the toast's five
 * seconds, so the next click landed on the toast instead of the button.
 */
export default function AppToaster() {
  const mode = useResolvedMode()
  const { t } = useTranslation()
  return (
    <>
      <Sonner
        theme={mode}
        containerAriaLabel={t('ui.toast.region')}
        position="top-center"
        closeButton
        visibleToasts={4}
        gap={10}
        offset={20}
        toastOptions={{ className: 'nx-toast', duration: 5000, closeButtonAriaLabel: t('ui.toast.close') }}
      />
      <ConfirmHost />
    </>
  )
}

/** Reads the resolved colour mode from <html data-color-mode> (no provider needed). */
function useResolvedMode(): 'light' | 'dark' {
  const read = () =>
    (typeof document !== 'undefined' && document.documentElement.getAttribute('data-color-mode') === 'dark'
      ? 'dark'
      : 'light') as 'light' | 'dark'
  const [mode, setMode] = useState(read)
  useEffect(() => {
    const obs = new MutationObserver(() => setMode(read()))
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-color-mode'] })
    return () => obs.disconnect()
  }, [])
  return mode
}
