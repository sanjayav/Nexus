import { useTranslation } from 'react-i18next'
import { useRoleLabels } from '../../../lib/roles'
import type { ApiPermission } from '../../../lib/api/users'

/**
 * Display text for roles and permissions. System roles are named from the
 * shared catalogue (zh names included); custom roles keep the name an admin
 * typed. Permissions read as plain sentences, grouped by area.
 */
export function useRoleText() {
  const { t } = useTranslation()
  const { roleName, roleDescription } = useRoleLabels()
  const permLabel = (p: Pick<ApiPermission, 'resource' | 'action' | 'description'>) =>
    t(`usersRoles.perm.${p.resource}_${p.action}`, { defaultValue: p.description })
  const resourceLabel = (resource: string) => t(`usersRoles.resource.${resource}`, { defaultValue: resource })
  return { roleName, roleDescription, permLabel, resourceLabel }
}

/** Permissions grouped by resource, in catalogue order. */
export function groupPermissions<P extends { resource: string }>(list: P[]): Array<[string, P[]]> {
  const map = new Map<string, P[]>()
  for (const p of list) map.set(p.resource, [...(map.get(p.resource) ?? []), p])
  return [...map.entries()]
}
