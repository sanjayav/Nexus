import { useQuery, useQueryClient } from '@tanstack/react-query'
import { invitations } from '../api/tenancy'
import { roles, users } from '../api/users'
import { queryKeys } from './keys'

/*
 * The people directory — users, roles and pending invitations. /admin/users
 * and the setup steps (/setup) read the same cached lists, so a change made
 * on one page shows on the other without a refetch dance.
 */

/** Roles change rarely (an admin edits them on purpose). */
const ROLES_STALE = 5 * 60_000

export function useUsers() {
  return useQuery({ queryKey: queryKeys.users.list(), queryFn: () => users.list() })
}

export function useRoles() {
  return useQuery({ queryKey: queryKeys.roles.list(), queryFn: () => roles.list(), staleTime: ROLES_STALE })
}

export function useInvitations() {
  return useQuery({ queryKey: queryKeys.invitations.list(), queryFn: () => invitations.list() })
}

/** After an invitation is sent, resent or revoked: the list and the setup checklist change. */
export function useInvitationsChanged() {
  const qc = useQueryClient()
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: queryKeys.invitations.all }),
      qc.invalidateQueries({ queryKey: queryKeys.setup.all }),
    ])
}
