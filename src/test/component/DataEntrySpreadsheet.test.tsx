/**
 * /data/spreadsheet — loading, empty, error + retry, and the power-user
 * flows: type into a value cell (autosave), filter by search, bulk submit.
 */
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { http, HttpResponse, delay } from 'msw'
import { server } from '../server'
import { TestProviders } from '../providers'
import { setToken } from '../../lib/session'
import { FRAMEWORKS, FrameworkContext } from '../../lib/frameworks'
import DataEntrySpreadsheet from '../../features/data-entry/DataEntrySpreadsheet'

const GRI = FRAMEWORKS.find((f) => f.id === 'gri') ?? FRAMEWORKS[0]

function signIn() {
  setToken('test-token')
  localStorage.setItem(
    'aeiforo_auth_user',
    JSON.stringify({
      id: 'u1',
      email: 'maya@example.com',
      name: 'Maya',
      role: 'FM',
      tenantId: 'o1',
      roles: ['data_contributor'],
      roleNames: ['Data contributor'],
      permissions: ['data.enter', 'data.upload'],
      primaryRole: 'data_contributor',
      homeRoute: '/',
      isPlatformOperator: false,
    }),
  )
}

const wire = (over: Record<string, unknown> = {}) => ({
  id: 'a1',
  framework_id: 'gri',
  question_id: 'q1',
  gri_code: '305-1',
  line_item: 'Gross Scope 1 GHG emissions',
  unit: 'tCO2e',
  entity_id: 'e1',
  assignee_email: 'maya@example.com',
  assignee_name: 'Maya',
  assignee_user_id: 'u1',
  entry_modes: ['Manual'],
  used_mode: null,
  due_date: '2026-12-31',
  status: 'in_progress',
  value: null,
  comment: null,
  evidence_ids: [],
  response_type: 'numeric',
  narrative_body: null,
  period_id: null,
  disclosure_position: null,
  assigned_by: 'so@example.com',
  assigned_at: '2026-01-01T00:00:00Z',
  last_updated: '2026-06-01T00:00:00Z',
  formula: null,
  row_version: 1,
  can_edit: true,
  can_review: false,
  can_approve: false,
  ...over,
})

const ROWS = [
  wire(),
  wire({ id: 'a2', question_id: 'q2', gri_code: '305-2', line_item: 'Gross Scope 2 GHG emissions', value: 120 }),
  wire({
    id: 'a3',
    question_id: 'q3',
    gri_code: '303-3',
    line_item: 'Water withdrawal',
    unit: 'megalitres',
    status: 'approved',
    value: 9,
    can_edit: false,
  }),
]

function mockOrg(mine: () => Response | Promise<Response>, onPost?: (body: Record<string, unknown>) => void) {
  server.use(
    http.get('/api/org', ({ request }) => {
      const view = new URL(request.url).searchParams.get('view')
      if (view === 'my-assignments') return mine()
      if (view === 'entities')
        return HttpResponse.json([{ id: 'e1', name: 'Eastern Plant', type: 'site', parent_id: null }])
      return HttpResponse.json([])
    }),
    http.post('/api/org', async ({ request }) => {
      const body = (await request.json()) as Record<string, unknown>
      onPost?.(body)
      const id = body.id as string
      const patch = (body.patch ?? {}) as Record<string, unknown>
      const base = ROWS.find((r) => r.id === id) ?? wire({ id })
      return HttpResponse.json({ ...base, ...patch, row_version: 2 })
    }),
  )
}

function renderPage() {
  return render(
    <MemoryRouter>
      <TestProviders>
        <FrameworkContext.Provider value={{ active: GRI, setActive: () => {}, enabled: ['gri'], setEnabled: () => {} }}>
          <DataEntrySpreadsheet />
        </FrameworkContext.Provider>
      </TestProviders>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  signIn()
})
afterEach(() => {
  localStorage.clear()
})

describe('Data entry spreadsheet', () => {
  it('shows a skeleton, then the rows and the workload summary', async () => {
    mockOrg(async () => {
      await delay(50)
      return HttpResponse.json(ROWS)
    })
    renderPage()
    expect(screen.getByRole('heading', { name: 'Data entry spreadsheet' })).toBeInTheDocument()
    expect(await screen.findByText('Gross Scope 1 GHG emissions')).toBeInTheDocument()
    expect(screen.getByText('305-2')).toBeInTheDocument()
    const summary = screen.getByRole('region', { name: 'Your assigned values' })
    expect(within(summary).getByText('2 of 3 values entered')).toBeInTheDocument()
  })

  it('shows the empty state when nothing is assigned', async () => {
    mockOrg(() => HttpResponse.json([]))
    renderPage()
    expect(await screen.findByText('Nothing assigned to you yet')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Open My Tasks' })).toBeInTheDocument()
  })

  it('shows an error with a retry that recovers', async () => {
    let fail = true
    mockOrg(() =>
      fail ? HttpResponse.json({ error: 'boom', code: 'server_error' }, { status: 500 }) : HttpResponse.json(ROWS),
    )
    renderPage()
    expect(await screen.findByText('Could not load assignments', {}, { timeout: 8000 })).toBeInTheDocument()
    fail = false
    await userEvent.click(screen.getByRole('button', { name: /try again|retry/i }))
    expect(await screen.findByText('Gross Scope 1 GHG emissions')).toBeInTheDocument()
  }, 15000)

  it('saves a typed number from the cell (type to edit, Enter to save)', async () => {
    const posts: Record<string, unknown>[] = []
    mockOrg(
      () => HttpResponse.json(ROWS),
      (b) => posts.push(b),
    )
    renderPage()
    const cell = await screen.findByRole('button', { name: 'Value for 305-1 Gross Scope 1 GHG emissions: —' })
    cell.focus()
    await userEvent.keyboard('42{Enter}')
    await waitFor(() => {
      expect(posts).toHaveLength(1)
    })
    expect(posts[0]).toMatchObject({
      action: 'update-assignment',
      id: 'a1',
      patch: { value: 42, formula: null, status: 'in_progress' },
    })
    expect(
      await screen.findByRole('button', { name: 'Value for 305-1 Gross Scope 1 GHG emissions: 42' }),
    ).toBeInTheDocument()
  })

  it('flags text that is neither a number nor a formula, without saving', async () => {
    const posts: Record<string, unknown>[] = []
    mockOrg(
      () => HttpResponse.json(ROWS),
      (b) => posts.push(b),
    )
    renderPage()
    const cell = await screen.findByRole('button', { name: 'Value for 305-1 Gross Scope 1 GHG emissions: —' })
    cell.focus()
    await userEvent.keyboard('abc{Enter}')
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Value for 305-1 Gross Scope 1 GHG emissions: —' })).toHaveAttribute(
        'aria-invalid',
        'true',
      )
    })
    expect(posts).toHaveLength(0)
  })

  it('does not offer editing on an approved row', async () => {
    mockOrg(() => HttpResponse.json(ROWS))
    renderPage()
    const cell = await screen.findByRole('button', { name: 'Value for 303-3 Water withdrawal: 9' })
    expect(cell).toHaveAttribute('aria-disabled', 'true')
  })

  it('filters rows by search and clears the filter from the empty state', async () => {
    mockOrg(() => HttpResponse.json(ROWS))
    renderPage()
    await screen.findByText('Gross Scope 1 GHG emissions')
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search disclosures…' }), 'water')
    expect(screen.queryByText('Gross Scope 1 GHG emissions')).not.toBeInTheDocument()
    expect(screen.getByText('Water withdrawal')).toBeInTheDocument()
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search disclosures…' }), 'zzz')
    expect(await screen.findByText('No rows match the current filters.')).toBeInTheDocument()
  })

  it('submits the selected rows that are ready for review', async () => {
    const posts: Record<string, unknown>[] = []
    mockOrg(
      () => HttpResponse.json(ROWS),
      (b) => posts.push(b),
    )
    renderPage()
    await screen.findByText('Gross Scope 1 GHG emissions')
    await userEvent.click(screen.getByRole('checkbox', { name: 'Select 305-1 Gross Scope 1 GHG emissions' }))
    await userEvent.click(screen.getByRole('checkbox', { name: 'Select 305-2 Gross Scope 2 GHG emissions' }))
    const bar = await screen.findByRole('toolbar', { name: 'Actions for selected rows' })
    expect(within(bar).getByText('2 selected')).toBeInTheDocument()
    // 305-1 has no value yet, so only 305-2 can be submitted.
    await userEvent.click(within(bar).getByRole('button', { name: 'Submit 1 for review' }))
    await waitFor(() => {
      expect(posts).toHaveLength(1)
    })
    expect(posts[0]).toMatchObject({ action: 'update-assignment', id: 'a2', patch: { status: 'submitted' } })
  })
})
