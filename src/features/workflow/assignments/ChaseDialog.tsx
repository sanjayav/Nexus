import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BellRing } from 'lucide-react'
import type { QuestionAssignment } from '../../../lib/api/assignments'
import { itemLabel } from '../../../lib/itemLabel'
import { Button, Dialog, Textarea } from '../../../ui'

const MAX_NOTE = 500

/**
 * 催办 with a note: the reminder goes to whoever holds the item up (the
 * contributor, or the reviewer/approver once it is submitted). The server
 * sends at most one reminder per item per 24 hours.
 */
export default function ChaseDialog({
  assignment: a,
  busy,
  onClose,
  onSend,
}: {
  assignment: QuestionAssignment | null
  busy: boolean
  onClose: () => void
  onSend: (a: QuestionAssignment, note: string) => Promise<boolean>
}) {
  const { t, i18n } = useTranslation()
  const [note, setNote] = useState('')
  const id = a?.id
  useEffect(() => {
    setNote('')
  }, [id])

  const send = async () => {
    if (!a) return
    if (await onSend(a, note)) onClose()
  }

  return (
    <Dialog
      open={a !== null}
      onClose={onClose}
      busy={busy}
      title={t('assignments.chase.dialogTitle')}
      description={
        a
          ? t('assignments.chase.dialogBody', {
              code: a.gri_code,
              item: itemLabel(a, i18n.language),
              name: a.assigneeName,
            })
          : undefined
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            {t('common.cancel')}
          </Button>
          <Button onClick={() => void send()} loading={busy} icon={<BellRing className="h-4 w-4" />}>
            {t('assignments.chase.send')}
          </Button>
        </>
      }
    >
      <Textarea
        label={t('assignments.chase.note')}
        hint={t('assignments.chase.noteHint')}
        value={note}
        maxLength={MAX_NOTE}
        rows={3}
        onChange={(e) => setNote(e.target.value)}
        placeholder={t('assignments.chase.notePlaceholder')}
      />
    </Dialog>
  )
}
