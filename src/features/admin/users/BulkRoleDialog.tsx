import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Dialog } from '../../../ui'
import type { ApiRole } from '../../../lib/api/users'
import RolePicker from '../../../components/shared/RolePicker'

/** Give the selected people one role (units they answer for stay as they are). */
export default function BulkRoleDialog({
  open,
  count,
  initialRoleId,
  roles,
  busy,
  onClose,
  onApply,
}: {
  open: boolean
  count: number
  initialRoleId: string
  roles: ApiRole[]
  busy: boolean
  onClose: () => void
  onApply: (roleId: string) => void
}) {
  const { t } = useTranslation()
  const [roleId, setRoleId] = useState(initialRoleId)
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) setRoleId(initialRoleId)
  }
  return (
    <Dialog
      open={open}
      onClose={onClose}
      busy={busy}
      size="md"
      title={t('usersRoles.bulk.roleTitle')}
      description={t('usersRoles.bulk.roleSubtitle', { count })}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('usersRoles.access.cancel')}
          </Button>
          <Button onClick={() => onApply(roleId)} disabled={!roleId} loading={busy}>
            {t('usersRoles.bulk.apply', { count })}
          </Button>
        </>
      }
    >
      <div className="max-h-[min(520px,60vh)] overflow-y-auto pr-1">
        <RolePicker legend={t('usersRoles.access.role')} roles={roles} value={roleId} onChange={setRoleId} />
      </div>
    </Dialog>
  )
}
