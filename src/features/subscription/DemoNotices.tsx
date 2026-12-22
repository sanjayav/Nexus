import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { ArrowRight, Eye, Sparkles } from 'lucide-react'
import { Banner, Button, Dialog } from '../../ui'
import { isPublicDemo, useAuth } from '../../lib/session'
import { onHttpEvent } from '../../lib/http/client'
import { TRIAL_DAYS } from '../../../shared/subscription'

/** Sign-up. Opened from a demo session, it signs the visitor out of the demo first (App.tsx). */
export const SIGNUP_PATH = '/signup'

function useStartTrial(): () => void {
  const navigate = useNavigate()
  return useCallback(() => void navigate(SIGNUP_PATH), [navigate])
}

/** The persistent shell banner of a public-demo session: read-only, and the way to a real trial. */
export function DemoBanner({ onStartTrial }: { onStartTrial: () => void }) {
  const { t } = useTranslation()
  return (
    <div data-testid="demo-banner">
      <Banner
        variant="shell"
        tone="brand"
        icon={<Eye />}
        title={t('subscription.demo.bannerTitle')}
        action={
          <Button
            size="xs"
            variant="secondary"
            className="whitespace-nowrap"
            onClick={onStartTrial}
            data-testid="demo-banner-cta"
          >
            {t('subscription.demo.bannerCta', { days: TRIAL_DAYS })}
            <ArrowRight className="h-3.5 w-3.5" aria-hidden />
          </Button>
        }
      />
    </div>
  )
}

/** Shown when the server refuses a write with 403 `demo_read_only`. Calm: one way forward, one way back. */
export function DemoReadOnlyDialog({
  open,
  onClose,
  onStartTrial,
}: {
  open: boolean
  onClose: () => void
  onStartTrial: () => void
}) {
  const { t } = useTranslation()
  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="sm"
      title={t('subscription.demo.dialogTitle')}
      description={t('subscription.demo.dialogBody', { days: TRIAL_DAYS })}
      media={
        <span className="inline-flex h-10 w-10 items-center justify-center rounded-[var(--radius-lg)] bg-[var(--color-brand-soft)] text-[var(--color-brand)]">
          <Sparkles className="h-5 w-5" aria-hidden />
        </span>
      }
      footer={
        <>
          <Button variant="ghost" onClick={onClose} data-testid="demo-keep-exploring">
            {t('subscription.demo.keepExploring')}
          </Button>
          <Button
            data-testid="demo-start-trial"
            onClick={() => {
              onClose()
              onStartTrial()
            }}
          >
            {t('subscription.demo.startTrial')}
          </Button>
        </>
      }
    >
      <p className="text-small text-[var(--text-secondary)]">{t('subscription.demo.dialogKeep')}</p>
    </Dialog>
  )
}

/**
 * Everything the public demo puts in the app shell, mounted once by the app
 * inside <AppShell> (like TrialNotices): the banner, published through `slot`
 * (the app passes its <ShellBanner id="demo">), and the read-only dialog each
 * time the HTTP client reports a write refused with 403 `demo_read_only`.
 * Renders nothing outside a public-demo session.
 */
export default function DemoNotices({ slot }: { slot: (banner: ReactNode) => ReactNode }) {
  const { user } = useAuth()
  const demo = isPublicDemo(user)
  const startTrial = useStartTrial()
  const [open, setOpen] = useState(false)

  useEffect(() => (demo ? onHttpEvent('demo_read_only', () => setOpen(true)) : undefined), [demo])

  if (!demo) return null
  return (
    <>
      {slot(<DemoBanner onStartTrial={startTrial} />)}
      <DemoReadOnlyDialog open={open} onClose={() => setOpen(false)} onStartTrial={startTrial} />
    </>
  )
}
