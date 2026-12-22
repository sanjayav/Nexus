/**
 * Assignment manager (/admin/assignments) against mocked org + workflow APIs:
 * load (KPIs, grouped table), empty, error with retry, filtering, the
 * routing editor, bulk selection and 催办.
 */
import '../../i18n'
import { render, screen, waitFor, within, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { http, HttpResponse } from 'msw'
import { server } from '../server'
import { TestProviders } from '../providers'
import AssignmentManager from '../../features/workflow/AssignmentManager'
import { ConfirmHost } from '../../ui/ConfirmSheet'
import { FrameworkContext, getFramework, type Framework } from '../../lib/frameworks'
import { setToken } from '../../lib/session'

const GRI = getFramework('gri') as Framework

const ENTITIES = [
  {
    id: 'g1',
    parent_id: null,
    parentId: null,
    type: 'group',
    name: 'Acme Group',
    created_at: '2026-01-01',
    createdAt: '2026-01-01',
  },
  {
    id: 'p1',
    parent_id: 'g1',
    parentId: 'g1',
    type: 'plant',
    name: 'Plant Alpha',
    created_at: '2026-01-01',
    createdAt: '2026-01-01',
  },
  {
    id: 'p2',
    parent_id: 'g1',
    parentId: 'g1',
    type: 'plant',
    name: 'Plant Beta',
    created_at: '2026-01-01',
    createdAt: '2026-01-01',
  },
]
const MEMBERS = [
  {
    id: 'm1',
    userId: 'u-maya',
    user_id: 'u-maya',
    name: 'Maya Prasert',
    email: 'maya@example.com',
    role: 'data_contributor',
    entityId: 'p1',
    entity_id: 'p1',
    createdAt: '2026-01-01',
  },
  {
    id: 'm2',
    userId: 'u-david',
    user_id: 'u-david',
    name: 'David Chen',
    email: 'david@example.com',
    role: 'subsidiary_lead',
    entityId: 'g1',
    entity_id: 'g1',
    createdAt: '2026-01-01',
  },
]

function wire(over: { id: string } & Record<string, unknown>) {
  return {
    framework_id: 'gri',
    unit: 'tCO2e',
    assignee_user_id: 'u-maya',
    assignee_email: 'maya@example.com',
    assignee_name: 'Maya Prasert',
    entry_modes: ['Manual'],
    used_mode: null,
    value: null,
    comment: null,
    evidence_ids: [],
    response_type: 'numeric',
    narrative_body: null,
    period_id: null,
    disclosure_position: null,
    assigned_by: 'admin@aeiforo.com',
    assigned_at: '2026-02-01T00:00:00Z',
    last_updated: '2026-02-01T00:00:00Z',
    formula: null,
    row_version: 1,
    is_overdue: false,
    due_date: '2027-06-30',
    ...over,
  }
}
const ASSIGNMENTS = [
  wire({
    id: 'a1',
    question_id: 'q1',
    gri_code: '305-1',
    line_item: 'Direct (Scope 1) GHG emissions',
    entity_id: 'p1',
    status: 'in_progress',
    due_date: '2026-01-15',
    is_overdue: true,
  }),
  wire({
    id: 'a2',
    question_id: 'q2',
    gri_code: '305-2',
    line_item: 'Energy indirect (Scope 2) GHG emissions',
    entity_id: 'p2',
    status: 'approved',
  }),
  wire({
    id: 'a3',
    question_id: 'q3',
    gri_code: '303-3',
    line_item: 'Water withdrawal',
    entity_id: 'p1',
    status: 'submitted',
  }),
]
const TREE = [
  ['q1', '305-1', 'Direct (Scope 1) GHG emissions'],
  ['q2', '305-2', 'Energy indirect (Scope 2) GHG emissions'],
  ['q3', '303-3', 'Water withdrawal'],
  ['q4', '2-1', 'Organizational details'],
].map(([id, code, item]) => ({
  id,
  section: 'GRI 300',
  subsection: 'Emissions',
  gri_code: code,
  line_item: item,
  unit: null,
  scope_split: null,
  default_workflow_role: 'FM',
  entry_mode_default: 'Manual',
  target_fy2026: null,
  footnote_refs: [],
  reporting_scope: 'group',
}))

interface Posted {
  action: string
  [k: string]: unknown
}

function mockApi({
  assignments = ASSIGNMENTS,
  failAssignments = false,
}: { assignments?: unknown[]; failAssignments?: boolean } = {}) {
  const posts: Posted[] = []
  let failing = failAssignments
  server.use(
    http.get('/api/org', ({ request }) => {
      const view = new URL(request.url).searchParams.get('view')
      if (view === 'assignments') {
        if (failing) {
          failing = false
          return HttpResponse.json({ error: 'Database unavailable', code: 'server_error' }, { status: 500 })
        }
        return HttpResponse.json(assignments)
      }
      if (view === 'entities') return HttpResponse.json(ENTITIES)
      if (view === 'members') return HttpResponse.json(MEMBERS)
      return HttpResponse.json([])
    }),
    http.get('/api/workflow', () => HttpResponse.json(TREE)),
    http.post('/api/org', async ({ request }) => {
      const body = (await request.json()) as Posted
      posts.push(body)
      if (body.action === 'update-assignment') {
        const row = ASSIGNMENTS.find((a) => a.id === body.id)
        return HttpResponse.json({ ...row, ...(body.patch as object), row_version: 2 })
      }
      if (body.action === 'chase-assignment') return HttpResponse.json({ ok: true, recipients: ['maya@example.com'] })
      return HttpResponse.json({ ok: true })
    }),
  )
  return posts
}

function renderPage(path = '/admin/assignments') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <TestProviders>
        <FrameworkContext.Provider value={{ active: GRI, setActive: () => {}, enabled: ['gri'], setEnabled: () => {} }}>
          <AssignmentManager />
          <ConfirmHost />
        </FrameworkContext.Provider>
      </TestProviders>
    </MemoryRouter>,
  )
}

const row = (code: string) => screen.getByText(code).closest('tr') as HTMLTableRowElement

beforeEach(() => {
  setToken('fake-jwt')
  localStorage.setItem(
    'aeiforo_auth_user',
    JSON.stringify({
      id: 'u1',
      email: 'admin@aeiforo.com',
      name: 'Test Admin',
      role: 'PA',
      tenantId: 'o1',
      roles: ['platform_admin'],
      permissions: ['admin.assignments'],
    }),
  )
})

describe('<AssignmentManager />', () => {
  it('loads the KPI row and the table grouped by entity', async () => {
    mockApi()
    renderPage()
    expect(await screen.findByText('Direct (Scope 1) GHG emissions')).toBeInTheDocument()
    const kpis = screen.getByRole('region', { name: 'Assignment overview' })
    expect(within(kpis).getByText('Held by 1 person')).toBeInTheDocument()
    // 4 disclosures in the questionnaire, 3 covered → 1 unassigned.
    expect(await within(kpis).findByText('Of 4 disclosures in GRI')).toBeInTheDocument()
    expect(within(kpis).getByText('1 of 3 signed off')).toBeInTheDocument()
    expect(screen.getByRole('rowheader', { name: /Plant Alpha/ })).toBeInTheDocument()
    expect(screen.getByRole('rowheader', { name: /Plant Beta/ })).toBeInTheDocument()
    expect(within(row('305-1')).getByText(/days late/)).toBeInTheDocument()
    expect(screen.getByText('3 assignments')).toBeInTheDocument()
  })

  it('filters by status and offers to clear filters when nothing matches', async () => {
    const user = userEvent.setup()
    mockApi()
    renderPage()
    await screen.findByText('Water withdrawal')
    await user.selectOptions(screen.getByLabelText('Filter by status'), 'approved')
    expect(screen.queryByText('Water withdrawal')).toBeNull()
    expect(screen.getByText('Energy indirect (Scope 2) GHG emissions')).toBeInTheDocument()
    expect(screen.getByText('Showing 1 of 3')).toBeInTheDocument()

    await user.type(screen.getByLabelText('Search code, disclosure or assignee'), 'nothing-like-this')
    expect(await screen.findByText('No assignments match these filters')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(await screen.findByText('Water withdrawal')).toBeInTheDocument()
  })

  it('shows the designed empty state and opens bulk assign from it', async () => {
    const user = userEvent.setup()
    mockApi({ assignments: [] })
    renderPage()
    expect(await screen.findByText('No assignments yet')).toBeInTheDocument()
    expect(screen.getByText('No one assigned yet')).toBeInTheDocument()
    const ctas = screen.getAllByRole('button', { name: 'Bulk assign' })
    await user.click(ctas[ctas.length - 1])
    expect(await screen.findByRole('dialog', { name: 'Bulk assign disclosures' })).toBeInTheDocument()
  })

  it('shows a retryable error when assignments fail to load', async () => {
    const user = userEvent.setup()
    mockApi({ failAssignments: true })
    renderPage()
    expect(await screen.findByText("Couldn't load assignments")).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /try again/i }))
    expect(await screen.findByText('Water withdrawal')).toBeInTheDocument()
  })

  it('opens the editor from a row and saves a new deadline', async () => {
    const user = userEvent.setup()
    const posts = mockApi()
    renderPage()
    await user.click(await screen.findByText('Water withdrawal'))
    const sheet = await screen.findByRole('dialog', { name: /303-3/ })
    fireEvent.change(within(sheet).getByLabelText('Due'), { target: { value: '2027-03-31' } })
    await user.click(within(sheet).getByRole('button', { name: 'Save changes' }))
    await waitFor(() =>
      expect(posts.find((p) => p.action === 'update-assignment')).toMatchObject({
        id: 'a3',
        patch: { due_date: '2027-03-31' },
      }),
    )
  })

  it('selects rows for bulk removal after confirmation', async () => {
    const user = userEvent.setup()
    const posts = mockApi()
    renderPage()
    await screen.findByText('Water withdrawal')
    await user.click(screen.getByLabelText('Select 305-1'))
    await user.click(screen.getByLabelText('Select 303-3'))
    const bar = screen.getByRole('toolbar', { name: 'Bulk actions' })
    expect(within(bar).getByText('2 selected')).toBeInTheDocument()
    await user.click(within(bar).getByRole('button', { name: /Remove/ }))
    await user.click(await screen.findByRole('button', { name: 'Remove 2 assignments' }))
    await waitFor(() =>
      expect(
        posts
          .filter((p) => p.action === 'remove-assignment')
          .map((p) => p.id)
          .sort(),
      ).toEqual(['a1', 'a3']),
    )
  })

  it('chases an overdue item in one click', async () => {
    const user = userEvent.setup()
    const posts = mockApi()
    renderPage()
    await screen.findByText('Direct (Scope 1) GHG emissions')
    await user.click(screen.getByRole('button', { name: 'Send a reminder for 305-1 (Maya Prasert)' }))
    await waitFor(() => expect(posts).toContainEqual({ action: 'chase-assignment', id: 'a1' }))
    // Approved items cannot be chased.
    expect(within(row('305-2')).queryByRole('button', { name: /Send a reminder/ })).toBeNull()
  })

  it('opens the new-assignment sheet from the ?new=1 deep link', async () => {
    mockApi()
    renderPage('/admin/assignments?new=1')
    expect(await screen.findByRole('dialog', { name: 'New assignment' })).toBeInTheDocument()
  })
})
