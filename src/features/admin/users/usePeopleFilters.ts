import { useMemo, useState } from 'react'
import type { ApiUser } from '../../../lib/api/users'

export type StatusFilter = 'all' | 'active' | 'inactive'

export interface PeopleFilters {
  search: string
  setSearch: (v: string) => void
  status: StatusFilter
  setStatus: (v: StatusFilter) => void
  /** Role id, '' = every role. */
  role: string
  setRole: (v: string) => void
  active: boolean
  clear: () => void
}

/** Pure filter for the people directory (search matches name, email and role name). */
export function filterPeople<U extends Pick<ApiUser, 'name' | 'email' | 'is_active' | 'roles'>>(
  users: U[],
  f: { search: string; status: StatusFilter; role: string },
  roleLabel: (r: { slug: string; name: string }) => string = (r) => r.name,
): U[] {
  const q = f.search.trim().toLowerCase()
  return users.filter(
    (u) =>
      (f.status === 'all' || (f.status === 'active') === u.is_active) &&
      (!f.role || u.roles.some((r) => r.id === f.role)) &&
      (!q ||
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.roles.some((r) => r.name.toLowerCase().includes(q) || roleLabel(r).toLowerCase().includes(q))),
  )
}

export default function usePeopleFilters(): PeopleFilters {
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState<StatusFilter>('all')
  const [role, setRole] = useState('')
  return useMemo(
    () => ({
      search,
      setSearch,
      status,
      setStatus,
      role,
      setRole,
      active: Boolean(search.trim()) || status !== 'all' || Boolean(role),
      clear: () => {
        setSearch('')
        setStatus('all')
        setRole('')
      },
    }),
    [search, status, role],
  )
}
