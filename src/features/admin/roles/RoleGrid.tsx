import { useTranslation } from 'react-i18next'
import { motion } from 'framer-motion'
import { MoreHorizontal, Pencil, Trash2 } from 'lucide-react'
import { Badge, IconButton, Menu } from '../../../ui'
import { stagger } from '../../../ui/motion'
import type { ApiRole } from '../../../lib/api/users'
import { dataScopeOf, roleOrder } from '../../../lib/roles'
import { useRoleText } from './roleText'

/** Every role as a card: who has it, what it can see, how much it can do. */
export default function RoleGrid({
  roles,
  onOpen,
  onEdit,
  onDelete,
}: {
  roles: ApiRole[]
  onOpen: (r: ApiRole) => void
  onEdit: (r: ApiRole) => void
  onDelete: (r: ApiRole) => void
}) {
  const { t } = useTranslation()
  const { roleName, roleDescription } = useRoleText()
  const sorted = [...roles].sort((a, b) =>
    Number(a.is_system) === Number(b.is_system) ? roleOrder(a.slug) - roleOrder(b.slug) : a.is_system ? 1 : -1,
  )
  return (
    <motion.ul {...stagger.container()} className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {sorted.map((r) => (
        <motion.li
          key={r.id}
          {...stagger.item}
          className="surface-paper group relative flex flex-col transition-[border-color,box-shadow] duration-150 hover:border-[var(--border-strong)] hover:shadow-[var(--shadow-raised)]"
        >
          <button
            type="button"
            onClick={() => onOpen(r)}
            className="flex flex-1 flex-col items-stretch rounded-[var(--radius-xl)] p-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand)]/40"
          >
            <span className="flex items-center gap-2 pr-9">
              <span className="type-h3 truncate text-[var(--text-primary)]">{roleName(r)}</span>
              {!r.is_system && <Badge variant="brand">{t('usersRoles.roles.custom')}</Badge>}
            </span>
            <span className="mt-1.5 line-clamp-2 min-h-[2.75em] text-small text-[var(--text-secondary)]">
              {roleDescription(r)}
            </span>
            <span className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-caption text-[var(--text-tertiary)]">
              <span className="tabular-nums text-[var(--text-primary)]">
                {t('usersRoles.roles.userCount', { count: r.userCount })}
              </span>
              <span aria-hidden>·</span>
              <span className="tabular-nums">
                {t('usersRoles.roles.permissionCount', { count: r.permissions.length })}
              </span>
              <span aria-hidden>·</span>
              <span>
                {dataScopeOf(r.slug) === 'org' ? t('usersRoles.roles.scopeOrg') : t('usersRoles.roles.scopeEntity')}
              </span>
            </span>
          </button>
          <div className="absolute right-2.5 top-2.5">
            <Menu
              align="end"
              width={200}
              aria-label={t('usersRoles.roles.actionsFor', { name: roleName(r) })}
              items={[
                {
                  id: 'edit',
                  label: r.is_system ? t('usersRoles.roles.editDescription') : t('usersRoles.roles.editRole'),
                  icon: <Pencil className="h-4 w-4" />,
                  onSelect: () => onEdit(r),
                },
                ...(!r.is_system
                  ? [
                      {
                        id: 'delete',
                        label: t('usersRoles.roles.deleteRole'),
                        icon: <Trash2 className="h-4 w-4" />,
                        danger: true,
                        onSelect: () => onDelete(r),
                      },
                    ]
                  : []),
              ]}
              trigger={(props) => (
                <IconButton
                  {...props}
                  label={t('usersRoles.roles.actionsFor', { name: roleName(r) })}
                  icon={<MoreHorizontal aria-hidden />}
                  reveal="dim"
                />
              )}
            />
          </div>
        </motion.li>
      ))}
    </motion.ul>
  )
}
