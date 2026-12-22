/** Roles and the permission catalogue — query keys and hooks for /admin/users (roles tab). */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { permissions, roles } from '../../../lib/api/users'
import { queryKeys } from '../../../lib/queries'

/** The role list itself is shared (queryKeys.roles, useRoles in lib/queries); the catalogue is admin-only. */
export const permissionKeys = {
  list: () => ['permissions', 'list'] as const,
}

export interface RoleForm {
  name: string
  slug: string
  description: string
  permissionIds: string[]
}

export function usePermissionCatalogue() {
  return useQuery({ queryKey: permissionKeys.list(), queryFn: () => permissions.list(), staleTime: 30 * 60_000 })
}

export function useSaveRole() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, form }: { id?: string; form: RoleForm }): Promise<void> => {
      if (id)
        await roles.update(id, { name: form.name, description: form.description, permissionIds: form.permissionIds })
      else await roles.create(form)
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.roles.all }),
  })
}

export function useDeleteRole() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => roles.delete(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.roles.all }),
  })
}
