import { useTranslation } from 'react-i18next'
import { MoreHorizontal, Pencil, Search, UserCheck, UserX } from 'lucide-react'
import {
  Avatar,
  Button,
  Check,
  IconButton,
  Input,
  Menu,
  SegmentedControl,
  Select,
  StatusPill,
  Table,
  TableFrame,
  TableToolbar,
  Td,
  Th,
  Tooltip,
  Tr,
} from '../../../ui'
import { useFmt } from '../../../lib/fmt'
import type { ApiRole, ApiUser } from '../../../lib/api/users'
import { useRoleText } from '../roles/roleText'
import { revealOnRowHover } from '../../../ui/tableMotion'
import type { PeopleFilters, StatusFilter } from './usePeopleFilters'

export interface PersonRow {
  user: ApiUser
  /** Unit names the person answers for; null = organisation-wide role. */
  scope: string[] | null
  isSelf: boolean
}

/**
 * The people directory: dense, filterable, multi-select. Each row says who the
 * person is, their role, the unit they answer for and when they last signed in.
 */
export default function PeopleTable({
  rows,
  total,
  roles,
  filters,
  selected,
  onToggle,
  onToggleAll,
  onEdit,
  onSetActive,
  onViewRole,
  empty,
}: {
  rows: PersonRow[]
  total: number
  roles: ApiRole[]
  filters: PeopleFilters
  selected: Set<string>
  onToggle: (id: string) => void
  onToggleAll: () => void
  onEdit: (u: ApiUser) => void
  onSetActive: (u: ApiUser, active: boolean) => void
  onViewRole: (roleId: string) => void
  empty: React.ReactNode
}) {
  const { t } = useTranslation()
  const f = useFmt()
  const { roleName } = useRoleText()
  const selectable = rows.filter((r) => !r.isSelf)
  const all = selectable.length > 0 && selectable.every((r) => selected.has(r.user.id))
  const some = selectable.some((r) => selected.has(r.user.id))

  const toolbar = (
    <TableToolbar
      search={
        <Input
          size="sm"
          type="search"
          aria-label={t('usersRoles.people.searchLabel')}
          placeholder={t('usersRoles.people.searchPlaceholder')}
          icon={<Search className="h-4 w-4" aria-hidden />}
          value={filters.search}
          onChange={(e) => filters.setSearch(e.target.value)}
        />
      }
      filters={
        <>
          <SegmentedControl<StatusFilter>
            size="sm"
            aria-label={t('usersRoles.people.statusLabel')}
            value={filters.status}
            onChange={filters.setStatus}
            options={[
              { value: 'all', label: t('usersRoles.people.all') },
              { value: 'active', label: t('usersRoles.people.active') },
              { value: 'inactive', label: t('usersRoles.people.inactive') },
            ]}
          />
          <Select
            size="sm"
            aria-label={t('usersRoles.people.roleFilter')}
            value={filters.role}
            onChange={(e) => filters.setRole(e.target.value)}
            options={[
              { value: '', label: t('usersRoles.people.allRoles') },
              ...roles.map((r) => ({ value: r.id, label: roleName(r) })),
            ]}
          />
        </>
      }
      actions={
        <span className="whitespace-nowrap text-caption tabular-nums text-[var(--text-tertiary)]">
          {t('usersRoles.people.count', { count: total })}
        </span>
      }
    />
  )

  return (
    <TableFrame toolbar={toolbar} maxHeight="min(640px, 70vh)">
      {rows.length === 0 ? (
        empty
      ) : (
        <Table>
          <thead>
            <tr>
              <Th sticky className="w-10 !pr-0">
                <Check
                  checked={all}
                  indeterminate={!all && some}
                  onChange={() => onToggleAll()}
                  className="-ml-1.5"
                  label={t('usersRoles.bulk.selectAll')}
                />
              </Th>
              <Th sticky>{t('usersRoles.people.colPerson')}</Th>
              <Th sticky className="hidden sm:table-cell">
                {t('usersRoles.people.colRole')}
              </Th>
              <Th sticky className="hidden lg:table-cell">
                {t('usersRoles.people.colScope')}
              </Th>
              <Th sticky className="hidden md:table-cell">
                {t('usersRoles.people.colStatus')}
              </Th>
              <Th sticky className="hidden md:table-cell">
                {t('usersRoles.people.colLastSeen')}
              </Th>
              <Th sticky className="w-[132px]">
                <span className="sr-only">{t('usersRoles.people.colActions')}</span>
              </Th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ user: u, scope, isSelf }) => {
              const role = u.roles.at(0)
              const on = selected.has(u.id)
              return (
                <Tr key={u.id} selected={on} className="group" aria-selected={on}>
                  <Td className="w-10 !pr-0">
                    {!isSelf && (
                      <Check
                        checked={on}
                        onChange={() => onToggle(u.id)}
                        className="-ml-1.5"
                        label={t('usersRoles.bulk.selectUser', { name: u.name })}
                      />
                    )}
                  </Td>
                  <Td>
                    <div className="flex min-w-0 items-center gap-3">
                      <Avatar name={u.name} size="md" />
                      <span className="min-w-0">
                        <span
                          className={`flex items-center gap-2 truncate font-medium ${u.is_active ? 'text-[var(--text-primary)]' : 'text-[var(--text-tertiary)]'}`}
                        >
                          {u.name}
                          {isSelf && (
                            <span className="text-caption font-normal text-[var(--text-tertiary)]">
                              {t('usersRoles.people.you')}
                            </span>
                          )}
                        </span>
                        <span className="block max-w-[260px] truncate text-caption text-[var(--text-tertiary)]">
                          {u.email}
                        </span>
                      </span>
                    </div>
                  </Td>
                  <Td className="hidden sm:table-cell">
                    {role ? (
                      <button
                        type="button"
                        onClick={() => onViewRole(role.id)}
                        className="rounded-[var(--radius-sm)] text-left text-[var(--text-primary)] underline decoration-[var(--border-strong)] decoration-dotted underline-offset-4 hover:decoration-[var(--text-primary)]"
                      >
                        {roleName(role)}
                      </button>
                    ) : (
                      <span className="text-[var(--text-tertiary)]">{t('usersRoles.people.noRole')}</span>
                    )}
                  </Td>
                  <Td muted={!scope || scope.length === 0} className="hidden max-w-[220px] truncate lg:table-cell">
                    {scope === null
                      ? t('usersRoles.people.orgWide')
                      : scope.length === 0
                        ? t('usersRoles.people.noScope')
                        : scope.join('、')}
                  </Td>
                  <Td className="hidden md:table-cell">
                    {u.is_active ? (
                      <StatusPill tone="success" dot>
                        {t('usersRoles.people.active')}
                      </StatusPill>
                    ) : (
                      <StatusPill tone="neutral">{t('usersRoles.people.inactive')}</StatusPill>
                    )}
                  </Td>
                  <Td muted className="hidden whitespace-nowrap tabular-nums md:table-cell">
                    {u.last_login ? (
                      <time dateTime={u.last_login} title={f.dateTime(u.last_login)}>
                        {f.relative(u.last_login)}
                      </time>
                    ) : (
                      t('usersRoles.people.never')
                    )}
                  </Td>
                  <Td className="text-right">
                    {!isSelf && (
                      <div className={`flex items-center justify-end gap-0.5 ${revealOnRowHover}`}>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => onEdit(u)}
                          icon={<Pencil className="h-3.5 w-3.5" aria-hidden />}
                          aria-label={t('usersRoles.people.editAccessFor', { name: u.name })}
                        >
                          {t('usersRoles.people.editAccess')}
                        </Button>
                        <Menu
                          align="end"
                          width={200}
                          aria-label={t('usersRoles.people.more', { name: u.name })}
                          items={[
                            u.is_active
                              ? {
                                  id: 'deactivate',
                                  label: t('usersRoles.people.deactivate'),
                                  icon: <UserX className="h-4 w-4" />,
                                  danger: true,
                                  onSelect: () => onSetActive(u, false),
                                }
                              : {
                                  id: 'reactivate',
                                  label: t('usersRoles.people.reactivate'),
                                  icon: <UserCheck className="h-4 w-4" />,
                                  onSelect: () => onSetActive(u, true),
                                },
                          ]}
                          trigger={(props) => (
                            <Tooltip content={t('usersRoles.people.more', { name: u.name })}>
                              <IconButton
                                {...props}
                                label={t('usersRoles.people.more', { name: u.name })}
                                icon={<MoreHorizontal aria-hidden />}
                              />
                            </Tooltip>
                          )}
                        />
                      </div>
                    )}
                  </Td>
                </Tr>
              )
            })}
          </tbody>
        </Table>
      )}
    </TableFrame>
  )
}
