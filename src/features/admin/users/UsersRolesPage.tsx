import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Pencil, Plus, UserCheck, UserPlus, UserX } from 'lucide-react'
import {
  BulkAction,
  BulkActionBar,
  Button,
  EmptyState,
  PageHeader,
  SideSheet,
  SkeletonCard,
  SkeletonTable,
  StateBoundary,
  StatLedger,
  Tabs,
  useConfirm,
} from '../../../ui'
import { useAuth } from '../../../lib/session'
import { hasPermission } from '../../../lib/rbac'
import {
  useEntities,
  useInvitations,
  useInvitationsChanged,
  useMembers,
  useRoles,
  useUsers,
} from '../../../lib/queries'
import type { ApiRole, ApiUser } from '../../../lib/api/users'
import InviteComposer from '../../../components/InviteComposer'
import InvitationList from '../../../components/InvitationList'
import SupportAccessPanel from '../components/SupportAccessPanel'
import RoleGrid from '../roles/RoleGrid'
import RoleEditorSheet from '../roles/RoleEditorSheet'
import RoleDetailSheet from '../roles/RoleDetailSheet'
import { useDeleteRole, usePermissionCatalogue } from '../roles/queries'
import { dataScopeOf } from '../../../lib/roles'
import { useRoleText } from '../roles/roleText'
import PeopleTable, { type PersonRow } from './PeopleTable'
import AccessSheet from './AccessSheet'
import BulkRoleDialog from './BulkRoleDialog'
import DemoRoleSwitcher from './DemoRoleSwitcher'
import { DEMO_PASSWORD } from './demoPassword'
import usePeopleFilters, { filterPeople } from './usePeopleFilters'
import usePeopleActions from './usePeopleActions'

type TabId = 'people' | 'invitations' | 'roles' | 'support'
const TABS: TabId[] = ['people', 'invitations', 'roles', 'support']

/**
 * /admin/users — people, invitations, roles and Nexus support access.
 * Executives read the ledger and invite; power users filter, multi-select
 * and change access in bulk. Each tab is deep-linkable (?tab=).
 */
export default function UsersRolesPage() {
  const { t } = useTranslation()
  const { user: me, permissions: myPermissions } = useAuth()
  const { roleName } = useRoleText()
  const confirm = useConfirm()
  const [params, setParams] = useSearchParams()
  const canSupport = hasPermission(myPermissions, 'admin.org')
  const tabs = TABS.filter((id) => id !== 'support' || canSupport)
  const raw = params.get('tab') as TabId | null
  const tab: TabId = raw && tabs.includes(raw) ? raw : 'people'
  const setTab = (id: string) =>
    setParams(
      (p) => {
        const n = new URLSearchParams(p)
        n.set('tab', id)
        return n
      },
      { replace: true },
    )

  const users = useUsers()
  const roles = useRoles()
  const perms = usePermissionCatalogue()
  const invites = useInvitations()
  const entities = useEntities()
  const members = useMembers()
  const invitesChanged = useInvitationsChanged()
  const deleteRole = useDeleteRole()
  const filters = usePeopleFilters()
  const actions = usePeopleActions(users.data ?? [])

  const [inviteOpen, setInviteOpen] = useState(false)
  const [editing, setEditing] = useState<ApiUser | null>(null)
  const [bulkRoleOpen, setBulkRoleOpen] = useState(false)
  const [viewing, setViewing] = useState<ApiRole | null>(null)
  const [roleEditor, setRoleEditor] = useState<ApiRole | 'new' | null>(null)

  const entityName = useMemo(() => new Map((entities.data ?? []).map((e) => [e.id, e.name])), [entities.data])
  const rows: PersonRow[] = useMemo(
    () =>
      filterPeople(users.data ?? [], filters, roleName).map((u) => ({
        user: u,
        isSelf: u.id === me?.id,
        scope:
          dataScopeOf(u.roles[0]?.slug) === 'org' && u.roles.length > 0
            ? null
            : [
                ...new Set(
                  (members.data ?? []).filter((m) => m.userId === u.id).map((m) => entityName.get(m.entityId) ?? ''),
                ),
              ].filter(Boolean),
      })),
    [users.data, filters, roleName, me?.id, members.data, entityName],
  )

  const all = users.data ?? []
  const active = all.filter((u) => u.is_active).length
  const pending = (invites.data ?? []).filter((i) => i.status === 'pending').length
  const roleList = roles.data ?? []

  async function removeRole(r: ApiRole) {
    const ok = await confirm({
      title: t('usersRoles.confirm.deleteRoleTitle', { name: roleName(r) }),
      description: t('usersRoles.confirm.deleteRoleBody', { count: r.userCount }),
      confirmLabel: t('usersRoles.roles.deleteRole'),
      tone: 'destructive',
    })
    if (ok)
      await actions.run(() => deleteRole.mutateAsync(r.id), t('usersRoles.toast.roleRemoved', { name: roleName(r) }))
  }

  const people = (
    <StateBoundary
      loading={users.isPending || roles.isPending}
      error={users.error ?? roles.error}
      onRetry={() => {
        void users.refetch()
        void roles.refetch()
      }}
      skeleton={<SkeletonTable rows={6} cols={5} framed />}
      errorState={{ title: t('usersRoles.error.title'), body: t('usersRoles.error.body') }}
    >
      {() => (
        <PeopleTable
          rows={rows}
          total={rows.length}
          roles={roleList}
          filters={filters}
          selected={actions.selected}
          onToggle={actions.toggle}
          onToggleAll={() => actions.toggleAll(rows.filter((r) => !r.isSelf).map((r) => r.user.id))}
          onEdit={setEditing}
          onSetActive={(u, on) => void actions.setActive([u], on)}
          onViewRole={(id) => setViewing(roleList.find((r) => r.id === id) ?? null)}
          empty={
            filters.active ? (
              <EmptyState
                variant="filtered"
                title={t('usersRoles.empty.noMatchTitle')}
                body={t('usersRoles.empty.noMatchBody')}
                onClearFilters={filters.clear}
                size="sm"
              />
            ) : (
              <EmptyState
                art="inbox"
                title={t('usersRoles.empty.noUsersTitle')}
                body={t('usersRoles.empty.noUsersBody')}
                cta={{ label: t('usersRoles.empty.addFirst'), onClick: () => setInviteOpen(true) }}
                size="sm"
              />
            )
          }
        />
      )}
    </StateBoundary>
  )

  return (
    <div>
      <PageHeader
        title={t('usersRoles.title')}
        description={t('usersRoles.description')}
        actions={
          <>
            {tab === 'roles' && (
              <Button
                variant="secondary"
                onClick={() => setRoleEditor('new')}
                icon={<Plus className="h-4 w-4" aria-hidden />}
              >
                {t('usersRoles.roles.newRole')}
              </Button>
            )}
            <Button onClick={() => setInviteOpen(true)} icon={<UserPlus className="h-4 w-4" aria-hidden />}>
              {t('usersRoles.invite')}
            </Button>
          </>
        }
      >
        <Tabs
          variant="underline"
          aria-label={t('usersRoles.tabs.label')}
          activeTab={tab}
          onChange={setTab}
          tabs={tabs.map((id) => ({
            id,
            label: t(`usersRoles.tabs.${id}`),
            count:
              id === 'people'
                ? users.data?.length
                : id === 'invitations'
                  ? pending || undefined
                  : id === 'roles'
                    ? roles.data?.length
                    : undefined,
          }))}
        />
      </PageHeader>

      <StatLedger
        className="mb-10"
        aria-label={t('usersRoles.kpi.label')}
        loading={users.isPending || roles.isPending}
        items={[
          { id: 'members', label: t('usersRoles.kpi.members'), value: all.length, tone: 'neutral' },
          {
            id: 'active',
            label: t('usersRoles.kpi.active'),
            value: active,
            tone: 'success',
            hint: t('usersRoles.kpi.activeHint', { count: all.length - active }),
          },
          {
            id: 'pending',
            label: t('usersRoles.kpi.pending'),
            value: invites.data ? pending : null,
            tone: pending > 0 ? 'info' : 'neutral',
            hint: t('usersRoles.kpi.pendingHint'),
            onClick: () => setTab('invitations'),
          },
          {
            id: 'roles',
            label: t('usersRoles.kpi.roles'),
            value: roleList.length,
            tone: 'brand',
            hint: t('usersRoles.kpi.rolesHint', { count: roleList.filter((r) => !r.is_system).length }),
            onClick: () => setTab('roles'),
          },
        ]}
      />

      {tab === 'people' && (
        <div className="space-y-10">
          {people}
          {DEMO_PASSWORD && <DemoRoleSwitcher />}
        </div>
      )}

      {tab === 'invitations' && (
        <StateBoundary
          loading={invites.isPending}
          error={invites.error}
          onRetry={() => void invites.refetch()}
          skeleton={<SkeletonTable rows={4} cols={4} framed />}
        >
          {() => (
            <div className="space-y-3">
              <p className="max-w-[65ch] text-small text-[var(--text-secondary)]">
                {t('usersRoles.invitations.intro')}
              </p>
              <InvitationList invitations={invites.data ?? []} onChange={() => void invitesChanged()} />
            </div>
          )}
        </StateBoundary>
      )}

      {tab === 'roles' && (
        <StateBoundary
          loading={roles.isPending}
          error={roles.error}
          onRetry={() => void roles.refetch()}
          skeleton={
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
              <SkeletonCard />
              <SkeletonCard />
              <SkeletonCard />
            </div>
          }
          errorState={{ title: t('usersRoles.error.rolesTitle'), body: t('usersRoles.error.body') }}
          empty={roleList.length === 0}
          emptyState={{
            art: 'setup',
            title: t('usersRoles.empty.noRolesTitle'),
            body: t('usersRoles.empty.noRolesBody'),
            cta: { label: t('usersRoles.roles.newRole'), onClick: () => setRoleEditor('new') },
            framed: true,
          }}
        >
          {() => (
            <div className="space-y-4">
              <p className="max-w-[65ch] text-small text-[var(--text-secondary)]">{t('usersRoles.roles.intro')}</p>
              <RoleGrid
                roles={roleList}
                onOpen={setViewing}
                onEdit={setRoleEditor}
                onDelete={(r) => void removeRole(r)}
              />
            </div>
          )}
        </StateBoundary>
      )}

      {tab === 'support' && canSupport && <SupportAccessPanel />}

      <BulkActionBar
        count={actions.selected.size}
        countLabel={t('usersRoles.bulk.selected', { count: actions.selected.size })}
        clearLabel={t('usersRoles.bulk.clear')}
        aria-label={t('usersRoles.bulk.toolbar')}
        onClear={actions.clear}
      >
        <BulkAction onClick={() => setBulkRoleOpen(true)} icon={<Pencil />}>
          {t('usersRoles.bulk.changeRole')}
        </BulkAction>
        {actions.selectedUsers.some((u) => !u.is_active) && (
          <BulkAction onClick={() => void actions.setActive(actions.selectedUsers, true)} icon={<UserCheck />}>
            {t('usersRoles.bulk.reactivate')}
          </BulkAction>
        )}
        {actions.selectedUsers.some((u) => u.is_active) && (
          <BulkAction
            tone="danger"
            onClick={() => void actions.setActive(actions.selectedUsers, false)}
            icon={<UserX />}
          >
            {t('usersRoles.bulk.deactivate')}
          </BulkAction>
        )}
      </BulkActionBar>

      <SideSheet
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        width={760}
        title={t('usersRoles.inviteSheet.title')}
        description={t('usersRoles.inviteSheet.description')}
      >
        <InviteComposer roles={roleList} entities={entities.data ?? []} onSent={() => void invitesChanged()} />
      </SideSheet>
      <AccessSheet
        user={editing}
        roles={roleList}
        entities={entities.data ?? []}
        memberships={members.data ?? []}
        onClose={() => setEditing(null)}
      />
      <BulkRoleDialog
        open={bulkRoleOpen}
        count={actions.selected.size}
        initialRoleId={actions.commonRoleId}
        roles={roleList}
        busy={actions.busy}
        onClose={() => setBulkRoleOpen(false)}
        onApply={(roleId) => void actions.changeRole(roleId).then(() => setBulkRoleOpen(false))}
      />
      <RoleDetailSheet
        role={viewing}
        permissions={perms.data ?? []}
        people={all}
        onClose={() => setViewing(null)}
        onEdit={(r) => {
          setViewing(null)
          setRoleEditor(r)
        }}
      />
      <RoleEditorSheet
        open={roleEditor !== null}
        initial={roleEditor === 'new' ? null : roleEditor}
        permissions={perms.data ?? []}
        onClose={() => setRoleEditor(null)}
      />
    </div>
  )
}
