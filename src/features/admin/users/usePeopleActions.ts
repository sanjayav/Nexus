import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { notify, useConfirm } from '../../../ui'
import { errorMessage } from '../../../lib/http/client'
import type { ApiUser } from '../../../lib/api/users'
import { useBulkUpdateUsers } from './queries'

/**
 * Selection and the actions that work on it (also used for one person):
 * activate / deactivate with a confirmation, change role, with one toast
 * that says how many changed and how many failed.
 */
export default function usePeopleActions(users: ApiUser[]) {
  const { t } = useTranslation()
  const confirm = useConfirm()
  const bulk = useBulkUpdateUsers()
  const [selected, setSelected] = useState<Set<string>>(new Set())

  // Drop selections for people who are no longer listed.
  useEffect(() => {
    setSelected((prev) => {
      if (prev.size === 0) return prev
      const ids = new Set(users.map((u) => u.id))
      const next = new Set([...prev].filter((id) => ids.has(id)))
      return next.size === prev.size ? prev : next
    })
  }, [users])

  const selectedUsers = useMemo(() => users.filter((u) => selected.has(u.id)), [users, selected])
  const firstRole = selectedUsers[0]?.roles[0]?.id ?? ''
  const commonRoleId = selectedUsers.every((u) => (u.roles[0]?.id ?? '') === firstRole) ? firstRole : ''

  const toggle = (id: string) =>
    setSelected((prev) => {
      const n = new Set(prev)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })
  const toggleAll = (ids: string[]) =>
    setSelected((prev) => {
      const n = new Set(prev)
      const all = ids.length > 0 && ids.every((id) => n.has(id))
      for (const id of ids) {
        if (all) n.delete(id)
        else n.add(id)
      }
      return n
    })
  const clear = () => setSelected(new Set())

  async function run(fn: () => Promise<unknown>, success: string) {
    try {
      await fn()
      notify.success(success)
    } catch (e) {
      notify.error(t('usersRoles.toast.failed', { message: errorMessage(e) }))
    }
  }

  async function apply(ids: string[], patch: { isActive?: boolean; roleIds?: string[] }, success: string) {
    try {
      const r = await bulk.mutateAsync({ ids, patch })
      if (r.failed === 0) notify.success(success)
      else notify.error(t('usersRoles.bulk.partialFailure', { failed: r.failed, count: r.count }))
      clear()
    } catch (e) {
      notify.error(t('usersRoles.toast.failed', { message: errorMessage(e) }))
    }
  }

  async function setActive(list: ApiUser[], on: boolean) {
    const targets = list.filter((u) => u.is_active !== on)
    if (targets.length === 0) return
    const one = targets.length === 1 ? targets[0] : null
    if (!on) {
      const ok = await confirm({
        title: one
          ? t('usersRoles.confirm.deactivateTitle', { name: one.name })
          : t('usersRoles.bulk.deactivateTitle', { count: targets.length }),
        description: one ? t('usersRoles.confirm.deactivateBody') : t('usersRoles.bulk.deactivateBody'),
        confirmLabel: one
          ? t('usersRoles.people.deactivate')
          : t('usersRoles.bulk.deactivateConfirm', { count: targets.length }),
        tone: 'destructive',
      })
      if (!ok) return
    }
    const success = one
      ? t(on ? 'usersRoles.toast.userReactivated' : 'usersRoles.toast.userDeactivated', { name: one.name })
      : t(on ? 'usersRoles.bulk.reactivated' : 'usersRoles.bulk.deactivated', { count: targets.length })
    await apply(
      targets.map((u) => u.id),
      { isActive: on },
      success,
    )
  }

  async function changeRole(roleId: string) {
    const ids = [...selected]
    await apply(ids, { roleIds: [roleId] }, t('usersRoles.bulk.roleChanged', { count: ids.length }))
  }

  return {
    selected,
    selectedUsers,
    commonRoleId,
    toggle,
    toggleAll,
    clear,
    setActive,
    changeRole,
    run,
    busy: bulk.isPending,
  }
}
