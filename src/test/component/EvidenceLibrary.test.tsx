/**
 * /data/evidence — loading, empty, error + retry, the coverage figures,
 * switching to "missing evidence", search, opening a row, and the
 * `?upload=1` hand-off notice.
 */
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { http, HttpResponse, delay } from 'msw'
import { server } from '../server'
import { TestProviders } from '../providers'
import { setToken } from '../../lib/session'
import EvidenceLibrary from '../../features/data-entry/EvidenceLibrary'

function signIn() {
  setToken('test-token')
  localStorage.setItem(
    'aeiforo_auth_user',
    JSON.stringify({
      id: 'u1',
      email: 'so@example.com',
      name: 'Sam',
      role: 'SO',
      tenantId: 'o1',
      roles: ['group_sustainability_officer'],
      roleNames: ['Sustainability officer'],
      permissions: ['data.view', 'workflow.review'],
      primaryRole: 'group_sustainability_officer',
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
  assignee_user_id: 'u2',
  entry_modes: ['Manual'],
  used_mode: null,
  due_date: null,
  status: 'approved',
  value: 10,
  comment: null,
  evidence_ids: ['f1', 'f2'],
  response_type: 'numeric',
  narrative_body: null,
  period_id: null,
  disclosure_position: null,
  assigned_by: 'so@example.com',
  assigned_at: '2026-01-01T00:00:00Z',
  last_updated: '2026-06-01T00:00:00Z',
  formula: null,
  row_version: 1,
  ...over,
})

const ROWS = [
  wire(),
  wire({
    id: 'a2',
    question_id: 'q2',
    gri_code: '303-3',
    line_item: 'Water withdrawal',
    status: 'submitted',
    evidence_ids: [],
  }),
  wire({
    id: 'a3',
    question_id: 'q3',
    gri_code: '302-1',
    line_item: 'Fuel consumption',
    status: 'in_progress',
    evidence_ids: ['f3'],
    last_updated: '2026-07-01T00:00:00Z',
  }),
]

function mockAssignments(handler: () => Response | Promise<Response>) {
  server.use(
    http.get('/api/org', ({ request }) => {
      const view = new URL(request.url).searchParams.get('view')
      if (view === 'assignments') return handler()
      if (view === 'entities')
        return HttpResponse.json([{ id: 'e1', name: 'Eastern Plant', type: 'site', parent_id: null }])
      return HttpResponse.json([])
    }),
  )
}

function Where() {
  const l = useLocation()
  return <span data-testid="where">{l.pathname + l.search}</span>
}

function renderPage(path = '/data/evidence') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <TestProviders>
        <Routes>
          <Route path="/data/evidence" element={<EvidenceLibrary />} />
          <Route path="/data/entry/:questionId" element={<Where />} />
        </Routes>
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

describe('Evidence library', () => {
  it('loads coverage figures and the disclosures with evidence, newest first', async () => {
    mockAssignments(async () => {
      await delay(30)
      return HttpResponse.json(ROWS)
    })
    renderPage()
    expect(screen.getByText('Listing every file attached to disclosures across this org.')).toBeInTheDocument()
    expect(await screen.findByText('3 files attached across 2 disclosures.')).toBeInTheDocument()
    const stats = screen.getByRole('region', { name: 'Evidence at a glance' })
    expect(within(stats).getByText('of 2 submitted values')).toBeInTheDocument()
    const table = screen.getAllByRole('table')[0]
    const bodyRows = within(table).getAllByRole('row').slice(1)
    expect(bodyRows.map((r) => within(r).getAllByRole('cell')[0].textContent)).toEqual([
      '302-1Fuel consumption',
      '305-1Gross Scope 1 GHG emissions',
    ])
  })

  it('switches to submitted values missing evidence, and opens one', async () => {
    mockAssignments(() => HttpResponse.json(ROWS))
    renderPage()
    await screen.findByText('3 files attached across 2 disclosures.')
    await userEvent.click(screen.getByRole('radio', { name: 'Missing evidence · 1' }))
    const table = screen.getAllByRole('table')[0]
    expect(within(table).getByText('Water withdrawal')).toBeInTheDocument()
    expect(within(table).queryByText('Fuel consumption')).not.toBeInTheDocument()
    await userEvent.click(within(table).getByRole('button', { name: 'Open 303-3' }))
    expect(await screen.findByTestId('where')).toHaveTextContent('/data/entry/q2?assignment=a2')
  })

  it('searches and offers to clear a search with no match', async () => {
    mockAssignments(() => HttpResponse.json(ROWS))
    renderPage()
    await screen.findByText('3 files attached across 2 disclosures.')
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search by code or wording' }), 'nothing-like-this')
    expect(await screen.findByText('No disclosure matches your search.')).toBeInTheDocument()
  })

  it('shows the empty state when nothing has been uploaded or submitted', async () => {
    mockAssignments(() => HttpResponse.json([wire({ status: 'in_progress', evidence_ids: [] })]))
    renderPage()
    expect(await screen.findByText('No evidence yet')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Open My Tasks' })).toBeInTheDocument()
  })

  it('shows an error with a retry that recovers', async () => {
    let fail = true
    mockAssignments(() =>
      fail ? HttpResponse.json({ error: 'down', code: 'server_error' }, { status: 500 }) : HttpResponse.json(ROWS),
    )
    renderPage()
    expect(await screen.findByText("Couldn't load evidence", {}, { timeout: 8000 })).toBeInTheDocument()
    fail = false
    await userEvent.click(screen.getByRole('button', { name: /try again|retry/i }))
    expect(await screen.findByText('3 files attached across 2 disclosures.')).toBeInTheDocument()
  }, 15000)

  it('explains where evidence is attached after "New → Evidence"', async () => {
    mockAssignments(() => HttpResponse.json(ROWS))
    renderPage('/data/evidence?upload=1')
    expect(await screen.findByText('Attach evidence to a disclosure')).toBeInTheDocument()
  })
})
