import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AnimatePresence, motion } from 'framer-motion'
import { Button, Select, SideSheet, notify } from '../../../ui'
import { collapseMotion } from '../../../ui/motion'
import { errorMessage } from '../../../lib/http/client'
import type { OrgEntity, OrgMember } from '../../../lib/api/org'
import type { ApiRole, ApiUser } from '../../../lib/api/users'
import RolePicker from '../../../components/shared/RolePicker'
import { dataScopeOf } from '../../../lib/roles'
import { useUpdateAccess } from './queries'
import { unitOptions } from '../../../lib/unitOptions'

/**
 * Edit one person's access: their role and, for unit-scoped roles, the unit
 * they answer for. Plain language first; the role list explains every choice.
 */
export default function AccessSheet({
  user,
  roles,
  entities,
  memberships,
  onClose,
}: {
  user: ApiUser | null
  roles: ApiRole[]
  entities: OrgEntity[]
  memberships: OrgMember[]
  onClose: () => void
}) {
  const { t } = useTranslation()
  const update = useUpdateAccess()
  const [roleId, setRoleId] = useState('')
  const [entityId, setEntityId] = useState('')
  const [touched, setTouched] = useState(false)
  // Reset the form when a different person is opened; keep the last person's
  // text while the sheet animates closed.
  const [forId, setForId] = useState<string | null>(null)
  const last = useRef<ApiUser | null>(null)
  if (user) last.current = user
  if (user && user.id !== forId) {
    setForId(user.id)
    setRoleId(user.roles[0]?.id ?? '')
    setEntityId(memberships.find((m) => m.userId === user.id)?.entityId ?? '')
    setTouched(false)
  }
  const shown = user ?? last.current
  const role = roles.find((r) => r.id === roleId)
  const scoped = role ? dataScopeOf(role.slug) === 'entity' : false
  const unitMissing = scoped && !entityId

  async function save() {
    setTouched(true)
    if (!user || !role || unitMissing) return
    try {
      await update.mutateAsync({
        user,
        roleId: role.id,
        roleSlug: role.slug,
        entityId: scoped ? entityId : null,
        memberships,
      })
      notify.success(t('usersRoles.access.saved', { name: user.name }))
      setForId(null)
      onClose()
    } catch (e) {
      notify.error(t('usersRoles.toast.failed', { message: errorMessage(e) }))
    }
  }

  return (
    <SideSheet
      open={user !== null}
      onClose={onClose}
      busy={update.isPending}
      width={560}
      title={t('usersRoles.access.title')}
      description={shown ? `${shown.name} · ${shown.email}` : undefined}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            {t('usersRoles.access.cancel')}
          </Button>
          <Button onClick={() => void save()} loading={update.isPending} disabled={!roleId} data-testid="access-save">
            {t('usersRoles.access.save')}
          </Button>
        </div>
      }
    >
      <div className="space-y-5">
        <RolePicker legend={t('usersRoles.access.role')} roles={roles} value={roleId} onChange={setRoleId} />
        <AnimatePresence initial={false}>
          {scoped && (
            <motion.div key="unit" {...collapseMotion}>
              <Select
                label={t('usersRoles.access.unit')}
                hint={t('usersRoles.access.unitHint')}
                error={touched && unitMissing ? t('usersRoles.access.needUnit') : undefined}
                value={entityId}
                onChange={(e) => setEntityId(e.target.value)}
                placeholder={t('usersRoles.access.chooseUnit')}
                options={unitOptions(entities)}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </SideSheet>
  )
}
