/**
 * /admin/users — loading, error + retry, filtering (with the filtered empty
 * state), editing one person's access (role + responsible unit) and a bulk
 * role change across a selection.
 */
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { http, HttpResponse, delay } from 'msw'
import { server } from '../server'
import { TestProviders } from '../providers'
import { setToken } from '../../lib/session'
import { ConfirmHost } from '../../ui/ConfirmSheet'
import UsersRoles from '../../features/admin/users/UsersRolesPage'

const ROLES = [
  {
    id: 'r-admin',
    name: 'Platform Admin',
    slug: 'platform_admin',
    description: '',
    is_system: true,
    created_at: '',
    permissions: [],
    userCount: 1,
  },
  {
    id: 'r-contrib',
    name: 'Data Contributor',
    slug: 'data_contributor',
    description: '',
    is_system: true,
    created_at: '',
    permissions: [],
    userCount: 1,
  },
  {
    id: 'r-viewer',
    name: 'Viewer',
    slug: 'viewer',
    description: '',
    is_system: true,
    created_at: '',
    permissions: [],
    userCount: 1,
  },
]
const role = (id: string) => {
  const r = ROLES.find((x) => x.id === id)!
  return { id: r.id, name: r.name, slug: r.slug }
}
const USERS = [
  {
    id: 'u1',
    email: 'admin@example.com',
    name: 'Admin Person',
    avatar_url: null,
    is_active: true,
    created_at: '',
    last_login: null,
    roles: [role('r-admin')],
  },
  {
    id: 'u2',
    email: 'ana@example.com',
    name: 'Ana Silva',
    avatar_url: null,
    is_active: true,
    created_at: '',
    last_login: null,
    roles: [role('r-viewer')],
  },
  {
    id: 'u3',
    email: 'li.wei@example.com',
    name: 'Li Wei',
    avatar_url: null,
    is_active: false,
    created_at: '',
    last_login: null,
    roles: [role('r-contrib')],
  },
]
const ENTITIES = [
  {
    id: 'g',
    parent_id: null,
    type: 'group',
    name: 'Group HQ',
    code: null,
    country: 'CN',
    equity: 100,
    industry: null,
    created_at: '',
  },
  {
    id: 'p1',
    parent_id: 'g',
    type: 'plant',
    name: 'North plant',
    code: null,
    country: 'CN',
    equity: 100,
    industry: null,
    created_at: '',
  },
]
const MEMBERS = [
  {
    id: 'm1',
    user_id: 'u3',
    entity_id: 'p1',
    email: 'li.wei@example.com',
    name: 'Li Wei',
    role: 'contributor',
    created_at: '',
  },
]

function signIn() {
  setToken('test-token')
  localStorage.setItem(
    'aeiforo_auth_user',
    JSON.stringify({
      id: 'u1',
      email: 'admin@example.com',
      name: 'Admin Person',
      role: 'SO',
      tenantId: 'o1',
      roles: ['platform_admin'],
      roleNames: ['Platform Admin'],
      permissions: ['admin.org', 'admin.users'],
      primaryRole: 'platform_admin',
      homeRoute: '/',
      isPlatformOperator: false,
    }),
  )
}

interface Calls {
  puts: Array<{ id: string | null; body: Record<string, unknown> }>
  orgPosts: Array<Record<string, unknown>>
}

function mockApi(opts: { failUsers?: () => boolean; slow?: boolean } = {}): Calls {
  const calls: Calls = { puts: [], orgPosts: [] }
  server.use(
    http.get('/api/users', async () => {
      if (opts.slow) await delay(60)
      return opts.failUsers?.() ? HttpResponse.json({ error: 'boom' }, { status: 500 }) : HttpResponse.json(USERS)
    }),
    http.put('/api/users', async ({ request }) => {
      const id = new URL(request.url).searchParams.get('id')
      const body = (await request.json()) as Record<string, unknown>
      calls.puts.push({ id, body })
      return HttpResponse.json({ ...USERS.find((u) => u.id === id), roles: [] })
    }),
    http.get('/api/roles', () => HttpResponse.json(ROLES)),
    http.get('/api/permissions', () => HttpResponse.json([])),
    http.get('/api/invitations', () => HttpResponse.json([])),
    http.get('/api/org', ({ request }) => {
      const view = new URL(request.url).searchParams.get('view')
      if (view === 'entities') return HttpResponse.json(ENTITIES)
      if (view === 'members') return HttpResponse.json(MEMBERS)
      return HttpResponse.json([])
    }),
    http.post('/api/org', async ({ request }) => {
      calls.orgPosts.push((await request.json()) as Record<string, unknown>)
      return HttpResponse.json({ ok: true })
    }),
  )
  return calls
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/admin/users']}>
      <TestProviders>
        <UsersRoles />
        <ConfirmHost />
      </TestProviders>
    </MemoryRouter>,
  )
}

const bodyRows = () => within(screen.getByRole('table')).getAllByRole('row').slice(1)

vi.setConfig({ testTimeout: 20_000 })
beforeEach(() => signIn())
afterEach(() => {
  localStorage.clear()
})

describe('Users & roles', () => {
  it('loads the directory with roles and the unit each person answers for', async () => {
    mockApi({ slow: true })
    renderPage()
    expect(screen.getAllByRole('status').some((el) => el.getAttribute('aria-busy') === 'true')).toBe(true)
    expect(await screen.findByText('Ana Silva')).toBeInTheDocument()
    expect(bodyRows()).toHaveLength(3)
    const li = bodyRows().find((r) => within(r).queryByText('Li Wei'))!
    expect(within(li).getByText('North plant')).toBeInTheDocument()
    // You can't select (or bulk-edit) yourself.
    const self = bodyRows().find((r) => within(r).queryByText('Admin Person'))!
    expect(within(self).queryByRole('checkbox')).not.toBeInTheDocument()
  })

  it('explains a load failure and recovers on retry', async () => {
    let failing = true
    mockApi({ failUsers: () => failing })
    renderPage()
    expect(await screen.findByRole('button', { name: /try again|retry/i })).toBeInTheDocument()
    failing = false
    await userEvent.click(screen.getByRole('button', { name: /try again|retry/i }))
    expect(await screen.findByText('Ana Silva')).toBeInTheDocument()
  })

  it('filters by search and status, with a way back from an empty result', async () => {
    mockApi()
    renderPage()
    await screen.findByText('Ana Silva')
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search people' }), 'contributor')
    await waitFor(() => expect(bodyRows()).toHaveLength(1))
    expect(within(bodyRows()[0]).getByText('Li Wei')).toBeInTheDocument()
    await userEvent.clear(screen.getByRole('searchbox', { name: 'Search people' }))
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search people' }), 'nobody-here')
    await userEvent.click(await screen.findByRole('button', { name: /clear filters/i }))
    await waitFor(() => expect(bodyRows()).toHaveLength(3))
  })

  it('changes one person to a unit-scoped role and asks which unit they answer for', async () => {
    const calls = mockApi()
    renderPage()
    await userEvent.click(await screen.findByRole('button', { name: 'Edit access for Ana Silva' }))
    const sheet = await screen.findByRole('dialog', { name: 'Edit access' })
    await userEvent.click(within(sheet).getByRole('radio', { name: /Data Contributor/ }))
    await userEvent.click(within(sheet).getByTestId('access-save'))
    expect(await within(sheet).findByText('Choose the unit this person answers for.')).toBeInTheDocument()
    expect(calls.puts).toHaveLength(0)

    await userEvent.selectOptions(within(sheet).getByLabelText('Responsible for'), 'p1')
    await userEvent.click(within(sheet).getByTestId('access-save'))
    await waitFor(() => expect(calls.puts).toEqual([{ id: 'u2', body: { roleIds: ['r-contrib'] } }]))
    await waitFor(() =>
      expect(calls.orgPosts).toContainEqual(
        expect.objectContaining({ action: 'add-member', entity_id: 'p1', email: 'ana@example.com' }),
      ),
    )
  })

  it('changes the role of several people at once', async () => {
    const calls = mockApi()
    renderPage()
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Select Ana Silva' }))
    await userEvent.click(screen.getByRole('checkbox', { name: 'Select Li Wei' }))
    await userEvent.click(screen.getByRole('button', { name: 'Change role' }))
    const dialog = await screen.findByRole('dialog', { name: 'Change role' })
    await userEvent.click(within(dialog).getByRole('radio', { name: /Viewer/ }))
    await userEvent.click(within(dialog).getByRole('button', { name: 'Apply to 2 people' }))
    await waitFor(() => expect(calls.puts.map((p) => p.id).sort()).toEqual(['u2', 'u3']))
    expect(calls.puts.every((p) => (p.body.roleIds as string[])[0] === 'r-viewer')).toBe(true)
  })
})
