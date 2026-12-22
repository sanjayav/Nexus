import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { Lock } from 'lucide-react'
import { Button, Dialog } from '../../ui'
import { WORKSPACE_ACCESS_PATH } from './TrialBanner'

/**
 * Shown the first time in a session that a change is refused because the
 * free trial has ended (HTTP 402 `trial_expired`): explains read-only in
 * plain words and offers the one way forward.
 */
export default function ReadOnlyDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="sm"
      title={t('subscription.readOnly.title')}
      description={t('subscription.readOnly.body')}
      media={
        <span className="inline-flex h-10 w-10 items-center justify-center rounded-[var(--radius-lg)] bg-[var(--status-warning-soft)] text-[var(--status-warning)]">
          <Lock className="h-5 w-5" aria-hidden />
        </span>
      }
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('subscription.readOnly.close')}
          </Button>
          <Button
            data-testid="read-only-cta"
            onClick={() => {
              onClose()
              void navigate(WORKSPACE_ACCESS_PATH)
            }}
          >
            {t('subscription.banner.request')}
          </Button>
        </>
      }
    >
      <p className="text-small text-[var(--text-secondary)]">{t('subscription.readOnly.keep')}</p>
    </Dialog>
  )
}
