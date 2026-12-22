/**
 * People in the organisation — query keys and hooks for /admin/users.
 * The directory lists themselves (users, roles, invitations) are shared
 * hooks in lib/queries/directory.ts, so a change here refreshes /setup too.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { queryKeys } from '../../../lib/queries'
import { supportAccess } from '../../../lib/api/tenancy'
import { users, type ApiUser } from '../../../lib/api/users'
import { orgApi, type OrgMember } from '../../../lib/api/org'

export const supportKeys = { list: () => ['support-access', 'list'] as const }

/** Everything a role or membership change can touch. */
function useAfterPeopleChange() {
  const qc = useQueryClient()
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: queryKeys.users.all }),
      qc.invalidateQueries({ queryKey: queryKeys.roles.all }),
      qc.invalidateQueries({ queryKey: queryKeys.org.members() }),
    ])
}

export interface AccessChange {
  user: ApiUser
  roleId: string
  roleSlug: string
  /** The unit the person answers for; null for organisation-wide roles. */
  entityId: string | null
  memberships: OrgMember[]
}

/**
 * Role first (PUT /api/users), then the unit: memberships of this person at
 * other units are removed and one at the chosen unit is upserted with the role.
 */
export function useUpdateAccess() {
  const after = useAfterPeopleChange()
  return useMutation({
    mutationFn: async (c: AccessChange) => {
      await users.update(c.user.id, { roleIds: [c.roleId] })
      if (!c.entityId) return
      const mine = c.memberships.filter((m) => m.userId === c.user.id)
      for (const m of mine.filter((x) => x.entityId !== c.entityId)) await orgApi.removeMember(m.id)
      await orgApi.addMember({
        entityId: c.entityId,
        userId: c.user.id,
        email: c.user.email,
        name: c.user.name,
        role: c.roleSlug,
      })
    },
    onSuccess: after,
  })
}

/** One PUT per person (there is no bulk endpoint); resolves with the failure count. */
export function useBulkUpdateUsers() {
  const after = useAfterPeopleChange()
  return useMutation({
    mutationFn: async ({ ids, patch }: { ids: string[]; patch: { isActive?: boolean; roleIds?: string[] } }) => {
      const results = await Promise.allSettled(ids.map((id) => users.update(id, patch)))
      return { count: ids.length, failed: results.filter((r) => r.status === 'rejected').length }
    },
    onSettled: after,
  })
}

export function useSupportGrants() {
  return useQuery({ queryKey: supportKeys.list(), queryFn: () => supportAccess.list() })
}

export function useDecideSupport() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'approve' | 'deny' | 'revoke' }) =>
      supportAccess.decide(id, action),
    onSuccess: () => qc.invalidateQueries({ queryKey: supportKeys.list() }),
  })
}
