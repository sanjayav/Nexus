import { useTranslation } from 'react-i18next'
import { systemRole } from '../../shared/access'

/**
 * Role display rules shared by /admin/users, the setup steps and the invite
 * composer: one order, one data-scope rule, one way to name a role.
 */

/** Order shown to admins: who sets up, who runs the cycle, who signs, who collects, who checks. */
export const ROLE_ORDER = [
  'platform_admin',
  'report_owner',
  'group_sustainability_officer',
  'board_signatory',
  'subsidiary_lead',
  'plant_manager',
  'data_contributor',
  'section_author',
  'narrative_owner',
  'auditor',
  'viewer',
] as const

/** Sort key for a role slug; custom roles sort after every system role. */
export function roleOrder(slug: string): number {
  const i = (ROLE_ORDER as readonly string[]).indexOf(slug)
  return i === -1 ? ROLE_ORDER.length : i
}

/** 'org' roles see the whole organisation; 'entity' roles see the unit they answer for. Custom roles default to 'entity'. */
export function dataScopeOf(slug: string | undefined): 'org' | 'entity' {
  return systemRole(slug)?.dataScope ?? 'entity'
}

/** System roles are named from the shared catalogue (zh names included); custom roles keep the name an admin typed. */
export function roleDisplayName(role: { slug: string; name: string }, zh: boolean): string {
  const sys = systemRole(role.slug)
  return sys ? (zh ? sys.nameZh : sys.name) : role.name
}

/** Role name and one-line description in the UI language. */
export function useRoleLabels() {
  const { t, i18n } = useTranslation()
  const zh = i18n.language.startsWith('zh')
  const roleName = (r: { slug: string; name: string }) => roleDisplayName(r, zh)
  const roleDescription = (r: { slug: string; description: string }) =>
    systemRole(r.slug) ? t(`usersRoles.roleDesc.${r.slug}`, { defaultValue: r.description }) : r.description
  return { roleName, roleDescription }
}
