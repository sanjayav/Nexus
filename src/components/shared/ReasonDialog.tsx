import { useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Dialog, Textarea } from '../../ui'
import { errorMessage } from '../../lib/http/client'

export interface ReasonDialogProps {
  open: boolean
  title: string
  /** What the action applies to (shown under the title). */
  subject?: ReactNode
  /** Why a reason is asked for and where it is recorded. */
  body: ReactNode
  label: string
  placeholder?: string
  confirmLabel: string
  onCancel: () => void
  /** Resolve to close; reject to keep the dialog open with the error shown. */
  onConfirm: (reason: string) => Promise<unknown>
  /** Fewest characters a reason may have (trimmed). Default 10. */
  minLength?: number
  /** Override the "12 / 10 characters minimum" hint. */
  counter?: (n: number, min: number) => string
}

/**
 * Capture an audit-logged reason (at least `minLength` characters) before a
 * consequential action — dismiss, suppress, override. Confirm stays disabled
 * until the reason is long enough; a failed save keeps the dialog open and
 * shows the error.
 */
export default function ReasonDialog({
  open,
  title,
  subject,
  body,
  label,
  placeholder,
  confirmLabel,
  onCancel,
  onConfirm,
  minLength = 10,
  counter,
}: ReasonDialogProps) {
  const { t } = useTranslation()
  const ref = useRef<HTMLTextAreaElement>(null)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const n = reason.trim().length
  const short = n < minLength

  const close = () => {
    setReason('')
    setErr(null)
    onCancel()
  }
  const submit = () => {
    if (short || busy) return
    setBusy(true)
    setErr(null)
    void onConfirm(reason.trim()).then(
      () => {
        setBusy(false)
        setReason('')
      },
      (e: unknown) => {
        setErr(errorMessage(e))
        setBusy(false)
      },
    )
  }

  return (
    <Dialog
      open={open}
      onClose={close}
      busy={busy}
      size="sm"
      title={title}
      description={subject}
      initialFocusRef={ref}
      footer={
        <>
          <Button variant="secondary" onClick={close} disabled={busy}>
            {t('common.cancel')}
          </Button>
          <Button variant="danger" onClick={submit} disabled={short} loading={busy}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <p className="text-caption text-[var(--text-tertiary)]">{body}</p>
        <Textarea
          ref={ref}
          label={label}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          rows={4}
          placeholder={placeholder}
          hint={counter ? counter(n, minLength) : t('components.reason.counter', { count: n, min: minLength })}
        />
        {err && (
          <p role="alert" className="text-caption text-[var(--status-danger)]">
            {err}
          </p>
        )}
      </form>
    </Dialog>
  )
}
