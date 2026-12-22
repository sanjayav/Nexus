import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Dialog, Field, controlClass } from '../../../../ui'

/** Pull a specific window instead of the default last 12 months. */
export default function SyncRangeDialog({
  open,
  busy,
  onClose,
  onSync,
}: {
  open: boolean
  busy: boolean
  onClose: () => void
  onSync: (range: { fromDate?: string; toDate?: string }) => void
}) {
  const { t } = useTranslation()
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [tried, setTried] = useState(false)
  const error = from && to && to < from ? t('connectorDetail.sync.rangeInvalid') : null
  const submit = () => {
    setTried(true)
    if (error) return
    onSync({ fromDate: from || undefined, toDate: to || undefined })
  }
  return (
    <Dialog
      open={open}
      onClose={onClose}
      busy={busy}
      title={t('connectorDetail.sync.rangeTitle')}
      description={t('connectorDetail.sync.rangeBody')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            {t('connectorDetail.disconnect.cancel')}
          </Button>
          <Button loading={busy} onClick={submit}>
            {t('connectorDetail.sync.syncNow')}
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('connectorDetail.sync.fromDate')} error={tried ? error : null}>
          <input
            type="date"
            className={controlClass({ invalid: tried && !!error })}
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
        </Field>
        <Field label={t('connectorDetail.sync.toDate')}>
          <input
            type="date"
            className={controlClass({ invalid: tried && !!error })}
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
        </Field>
      </div>
    </Dialog>
  )
}
