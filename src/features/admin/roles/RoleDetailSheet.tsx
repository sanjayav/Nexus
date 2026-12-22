import { useTranslation } from 'react-i18next'
import { Check, Minus } from 'lucide-react'
import { Avatar, Badge, Button, SideSheet } from '../../../ui'
import type { ApiPermission, ApiRole, ApiUser } from '../../../lib/api/users'
import { dataScopeOf } from '../../../lib/roles'
import { groupPermissions, useRoleText } from './roleText'

/** What a role can and cannot do, in plain sentences, and who holds it. */
export default function RoleDetailSheet({
  role,
  permissions,
  people,
  onClose,
  onEdit,
}: {
  role: ApiRole | null
  permissions: ApiPermission[]
  people: ApiUser[]
  onClose: () => void
  onEdit: (r: ApiRole) => void
}) {
  const { t } = useTranslation()
  const { roleName, roleDescription, permLabel, resourceLabel } = useRoleText()
  const granted = new Set(role?.permissions.map((p) => `${p.resource}.${p.action}`) ?? [])
  const holders = role ? people.filter((u) => u.roles.some((r) => r.id === role.id)) : []

  return (
    <SideSheet
      open={role !== null}
      onClose={onClose}
      width={560}
      title={role ? roleName(role) : ''}
      description={role ? roleDescription(role) : undefined}
      footer={
        role && (
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={onClose}>
              {t('usersRoles.roleDetail.close')}
            </Button>
            <Button variant="secondary" onClick={() => onEdit(role)}>
              {role.is_system ? t('usersRoles.roles.editDescription') : t('usersRoles.roles.editRole')}
            </Button>
          </div>
        )
      }
    >
      {role && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={role.is_system ? 'gray' : 'brand'}>
              {role.is_system ? t('usersRoles.roles.system') : t('usersRoles.roles.custom')}
            </Badge>
            <Badge variant="outline">
              {dataScopeOf(role.slug) === 'org' ? t('usersRoles.roles.scopeOrg') : t('usersRoles.roles.scopeEntity')}
            </Badge>
            <Badge variant="outline">{t('usersRoles.roles.permissionCount', { count: role.permissions.length })}</Badge>
          </div>
          {groupPermissions(permissions).map(([resource, perms]) => (
            <section key={resource}>
              <h3 className="mb-1.5 text-small font-medium text-[var(--text-primary)]">{resourceLabel(resource)}</h3>
              <ul className="space-y-1">
                {perms.map((p) => {
                  const can = granted.has(`${p.resource}.${p.action}`)
                  return (
                    <li
                      key={p.id}
                      className={`flex items-start gap-2 text-small ${can ? 'text-[var(--text-primary)]' : 'text-[var(--text-quaternary)]'}`}
                    >
                      {can ? (
                        <Check className="mt-0.5 h-4 w-4 flex-shrink-0 text-[var(--color-brand)]" aria-hidden />
                      ) : (
                        <Minus className="mt-0.5 h-4 w-4 flex-shrink-0" aria-hidden />
                      )}
                      <span>
                        <span className="sr-only">
                          {can ? t('usersRoles.roleDetail.can') : t('usersRoles.roleDetail.cannot')}:{' '}
                        </span>
                        {permLabel(p)}
                      </span>
                    </li>
                  )
                })}
              </ul>
            </section>
          ))}
          {holders.length > 0 && (
            <section>
              <h3 className="mb-2 text-small font-medium text-[var(--text-primary)]">
                {t('usersRoles.roleDetail.people')}
              </h3>
              <ul className="space-y-2">
                {holders.map((u) => (
                  <li key={u.id} className="flex items-center gap-2.5 text-small">
                    <Avatar name={u.name} size="sm" />
                    <span className="text-[var(--text-primary)]">{u.name}</span>
                    <span className="truncate text-caption text-[var(--text-tertiary)]">{u.email}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </SideSheet>
  )
}
