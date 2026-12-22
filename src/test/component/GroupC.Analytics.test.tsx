/**
 * /analytics — loading, error + retry, the no-data state (unlock checklist)
 * and the live panels: quality index, year-on-year movement with flags,
 * site scorecard and material-topic coverage.
 */
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { http, HttpResponse, delay } from 'msw'
import { server } from '../server'
import { TestProviders } from '../providers'
import { setToken } from '../../lib/session'
import { FRAMEWORKS, FrameworkContext } from '../../lib/frameworks'
import Analytics from '../../features/analytics/overview/AnalyticsPage'

const GRI = FRAMEWORKS.find((f) => f.id === 'gri') ?? FRAMEWORKS[0]

function signIn() {
  setToken('test-token')
  localStorage.setItem(
    'aeiforo_auth_user',
    JSON.stringify({
      id: 'u1',
      email: 'admin@example.com',
      name: 'Admin',
      role: 'SO',
      tenantId: 'o1',
      roles: ['org_admin'],
      roleNames: ['Organisation admin'],
      permissions: ['admin.org', 'analytics.view'],
      primaryRole: 'org_admin',
      homeRoute: '/',
      isPlatformOperator: false,
    }),
  )
}

const entity = (id: string, name: string) => ({
  id,
  parent_id: 'g',
  type: 'plant',
  name,
  code: null,
  country: 'CN',
  equity: 100,
  industry: null,
  created_at: '',
})
const assignment = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  framework_id: 'gri',
  question_id: `q-${id}`,
  gri_code: '305-1',
  line_item: `Indicator ${id}`,
  unit: 'tCO2e',
  entity_id: 'p1',
  assignee_email: 'a@example.com',
  assignee_name: 'A',
  assignee_user_id: null,
  entry_modes: ['manual'],
  used_mode: null,
  due_date: null,
  status: 'approved',
  value: 100,
  comment: null,
  evidence_ids: ['e1'],
  response_type: 'numeric',
  narrative_body: null,
  period_id: null,
  disclosure_position: null,
  assigned_by: 'u1',
  assigned_at: '2026-01-01T00:00:00Z',
  last_updated: '2026-01-05T00:00:00Z',
  formula: null,
  ...over,
})

interface Data {
  entities?: unknown[]
  assignments?: unknown[]
  topics?: unknown[]
  history?: Record<string, unknown[]>
  fail?: () => boolean
  slow?: boolean
}

function mockApi({ entities = [], assignments = [], topics = [], history = {}, fail, slow }: Data) {
  server.use(
    http.get('/api/org', async ({ request }) => {
      const view = new URL(request.url).searchParams.get('view')
      if (slow) await delay(60)
      if (view === 'assignments' && fail?.()) return HttpResponse.json({ error: 'boom' }, { status: 500 })
      if (view === 'entities') return HttpResponse.json(entities)
      if (view === 'assignments') return HttpResponse.json(assignments)
      return HttpResponse.json([])
    }),
    http.get('/api/materiality', () => HttpResponse.json({ topics, iros: [], stakeholders: [] })),
    http.get('/api/workflow', ({ request }) => {
      const id = new URL(request.url).searchParams.get('question_id') ?? ''
      return HttpResponse.json(history[id] ?? [])
    }),
  )
}

function renderPage() {
  return render(
    <MemoryRouter>
      <TestProviders>
        <FrameworkContext.Provider value={{ active: GRI, setActive: () => {}, enabled: ['gri'], setEnabled: () => {} }}>
          <Analytics />
        </FrameworkContext.Provider>
      </TestProviders>
    </MemoryRouter>,
  )
}

vi.setConfig({ testTimeout: 20_000 })
beforeEach(() => signIn())
afterEach(() => {
  localStorage.clear()
})

describe('Analytics overview', () => {
  it('shows a loading state, then explains there is no approved data yet', async () => {
    mockApi({ slow: true })
    renderPage()
    expect(screen.getAllByRole('status').some((el) => el.getAttribute('aria-busy') === 'true')).toBe(true)
    expect(await screen.findByText('No approved figures yet')).toBeInTheDocument()
    expect(screen.getByTestId('analytics-summary')).toHaveTextContent(/No approved figures yet for GRI/)
    const unlock = screen.getByTestId('analytics-unlock')
    expect(within(unlock).getByText('0 of 4 unlocked')).toBeInTheDocument()
    expect(within(unlock).getByRole('link', { name: /Set a climate target/ })).toHaveAttribute('href', '/admin/targets')
  })

  it('explains a load failure and recovers on retry', async () => {
    let failing = true
    mockApi({ fail: () => failing, entities: [entity('p1', 'North plant')], assignments: [assignment('a1')] })
    renderPage()
    expect(await screen.findByText("Analytics couldn't load")).toBeInTheDocument()
    failing = false
    await userEvent.click(screen.getByRole('button', { name: /try again|retry/i }))
    expect(await screen.findByTestId('dqi-panel')).toBeInTheDocument()
  })

  it('computes quality, flags large year-on-year movement and ranks sites', async () => {
    mockApi({
      entities: [entity('p1', 'North plant'), entity('p2', 'South plant')],
      assignments: [
        assignment('a1', { value: 130 }),
        assignment('a2', { entity_id: 'p2', gri_code: '303-5', line_item: 'Water withdrawal', unit: 'ML', value: 102 }),
        assignment('a3', { entity_id: 'p2', status: 'rejected', value: null }),
      ],
      history: {
        'q-a1': [{ year: 2024, value: '100', source_report: 'R' }],
        'q-a2': [{ year: 2024, value: 100, source_report: 'R' }],
      },
      topics: [
        {
          id: 't1',
          framework_id: 'gri',
          topic_name: 'Climate change',
          topic_category: 'Environment',
          linked_gri_codes: ['305-1', '305-2'],
          dma_status: 'material',
        },
      ],
    })
    renderPage()

    const table = await screen.findByTestId('variance-table')
    const rows = within(table).getAllByRole('row').slice(1)
    expect(rows[0]).toHaveAttribute('data-flag', 'warn')
    expect(within(rows[0]).getByText('Investigate')).toBeInTheDocument()
    expect(within(rows[1]).getByText('In range')).toBeInTheDocument()
    expect(screen.getByTestId('analytics-summary')).toHaveTextContent('1 figure moved more than 20 % year on year.')

    const panel = screen.getByTestId('dqi-panel')
    expect(within(panel).getByRole('progressbar', { name: 'Completeness' })).toHaveAttribute('aria-valuenow', '67')

    const sites = within(screen.getByTestId('plant-scorecard')).getAllByRole('row').slice(1)
    expect(sites.map((r) => within(r).getAllByRole('cell')[0].textContent)).toEqual([
      expect.stringContaining('North plant'),
      expect.stringContaining('South plant'),
    ])

    const coverage = screen.getByTestId('materiality-coverage')
    expect(within(coverage).getByText('Climate change')).toBeInTheDocument()
    expect(within(coverage).getByText('1/2 approved')).toBeInTheDocument()
    expect(within(coverage).getByText('1 GRI code not yet assigned')).toBeInTheDocument()
  })
})
