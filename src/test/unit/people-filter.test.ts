import { filterPeople } from '../../features/admin/users/usePeopleFilters'

const u = (
  name: string,
  email: string,
  is_active: boolean,
  roles: Array<{ id: string; slug: string; name: string }>,
) => ({ name, email, is_active, roles })

const people = [
  u('Li Wei', 'li.wei@example.com', true, [{ id: 'r1', slug: 'org_admin', name: 'Organisation admin' }]),
  u('Ana Silva', 'ana@example.com', false, [{ id: 'r2', slug: 'data_contributor', name: 'Data contributor' }]),
  u('Chen Jie', 'chen@example.com', true, []),
]

describe('people directory filter', () => {
  it('matches name, email and role name, case-insensitively', () => {
    expect(filterPeople(people, { search: 'LI WEI', status: 'all', role: '' }).map((p) => p.name)).toEqual(['Li Wei'])
    expect(filterPeople(people, { search: 'ana@', status: 'all', role: '' }).map((p) => p.name)).toEqual(['Ana Silva'])
    expect(filterPeople(people, { search: 'contributor', status: 'all', role: '' }).map((p) => p.name)).toEqual([
      'Ana Silva',
    ])
  })

  it('matches the localised role label too', () => {
    const zh = (r: { slug: string }) => (r.slug === 'org_admin' ? '组织管理员' : r.slug)
    expect(filterPeople(people, { search: '组织管理员', status: 'all', role: '' }, zh).map((p) => p.name)).toEqual([
      'Li Wei',
    ])
  })

  it('filters by status and by role id', () => {
    expect(filterPeople(people, { search: '', status: 'inactive', role: '' }).map((p) => p.name)).toEqual(['Ana Silva'])
    expect(filterPeople(people, { search: '', status: 'active', role: '' })).toHaveLength(2)
    expect(filterPeople(people, { search: '', status: 'all', role: 'r1' }).map((p) => p.name)).toEqual(['Li Wei'])
    expect(filterPeople(people, { search: ' ', status: 'all', role: '' })).toHaveLength(3)
  })
})
