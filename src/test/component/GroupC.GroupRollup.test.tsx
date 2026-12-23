/**
 * /aggregator — loading, empty (no organisation structure), error + retry,
 * and the main flow (consolidated total, tree collapse, switching disclosure).
 */
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { http, HttpResponse, delay } from 'msw'
import { server } from '../server'
import { TestProviders } from '../providers'
import { setToken } from '../../lib/session'
import { FRAMEWORKS, FrameworkContext } from '../../lib/frameworks'
import GroupRollup from '../../features/analytics/rollup/RollupPage'

const GRI = FRAMEWORKS.find((f) => f.id === 'gri') ?? FRAMEWORKS[0]

function signIn() {
  setToken('test-token')
  localStorage.setItem(
    'aeiforo_auth_user',
    JSON.stringify({
      id: 'u1',
      email: 'so@example.com',
      name: 'Officer',
      role: 'SO',
      tenantId: 'o1',
      roles: ['group_sustainability_officer'],
      roleNames: ['Group sustainability officer'],
      permissions: ['analytics.view', 'workflow.approve'],
      primaryRole: 'group_sustainability_officer',
      homeRoute: '/',
      isPlatformOperator: false,
    }),
  )
}

const question = (id: string, gri_code: string, line_item: string) => ({
  id,
  gri_code,
  line_item,
  line_item_zh: null,
  section: 'Emissions',
  subsection: 'GHG',
  unit: 'tCO2e',
  scope_split: null,
  default_workflow_role: 'FM',
  entry_mode_default: 'Manual',
  target_fy2026: null,
  footnote_refs: [],
  reporting_scope: 'group',
})
const entity = (id: string, parent_id: string | null, type: string, name: string, equity: number | null = null) => ({
  id,
  parent_id,
  type,
  name,
  code: null,
  country: null,
  equity,
  industry: null,
  included_from: null,
  created_at: '',
})
const assignment = (id: string, question_id: string, entity_id: string, value: number, status: string) => ({
  id,
  framework_id: 'gri',
  question_id,
  gri_code: '305-1',
  line_item: 'Scope 1',
  unit: 'tCO2e',
  entity_id,
  assignee_email: 'a@x',
  assignee_name: 'A',
  assignee_user_id: 'u',
  entry_modes: ['Manual'],
  used_mode: null,
  due_date: null,
  status,
  value,
  evidence_ids: [],
  response_type: 'numeric',
  narrative_body: null,
  period_id: null,
  disclosure_position: null,
  assigned_by: null,
  assigned_at: '',
  last_updated: '',
})

const TREE = [
  question('q1', '305-1', 'Direct (Scope 1) GHG emissions'),
  question('q2', '305-2', 'Energy indirect (Scope 2) GHG emissions'),
]
const ENTITIES = [
  entity('g', null, 'group', 'Aeiforo Group'),
  entity('s', 'g', 'subsidiary', 'East Subsidiary', 60),
  entity('p1', 's', 'plant', 'Plant One'),
  entity('p2', 'g', 'plant', 'Plant Two'),
]
const ASSIGNMENTS = [
  assignment('a1', 'q1', 'p1', 1000, 'approved'),
  assignment('a2', 'q1', 'p2', 250, 'submitted'),
  assignment('a3', 'q2', 'p2', 80, 'approved'),
]

function mock({
  tree = () => HttpResponse.json(TREE),
  entities = ENTITIES,
}: { tree?: () => Response | Promise<Response>; entities?: unknown[] } = {}) {
  server.use(
    http.get('/api/workflow', ({ request }) =>
      new URL(request.url).searchParams.get('view') === 'tree' ? tree() : HttpResponse.json([]),
    ),
    http.get('/api/org', ({ request }) => {
      const view = new URL(request.url).searchParams.get('view')
      if (view === 'entities') return HttpResponse.json(entities)
      if (view === 'assignments') return HttpResponse.json(ASSIGNMENTS)
      return HttpResponse.json([])
    }),
  )
}

function renderPage() {
  return render(
    <MemoryRouter>
      <TestProviders>
        <FrameworkContext.Provider value={{ active: GRI, setActive: () => {}, enabled: ['gri'], setEnabled: () => {} }}>
          <GroupRollup />
        </FrameworkContext.Provider>
      </TestProviders>
    </MemoryRouter>,
  )
}

// Interaction-heavy flows; keep headroom when the suite runs in parallel on a busy machine.
vi.setConfig({ testTimeout: 20_000 })

beforeEach(signIn)
afterEach(() => localStorage.clear())

describe('Group rollup page', () => {
  it('shows a loading state, then asks for an organisation structure when there is none', async () => {
    mock({
      tree: async () => {
        await delay(50)
        return HttpResponse.json(TREE)
      },
      entities: [],
    })
    renderPage()
    expect(screen.getAllByRole('status').some((el) => el.getAttribute('aria-busy') === 'true')).toBe(true)
    expect(await screen.findByText('No organisation structure yet')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Set up organisation' })).toHaveAttribute('href', '/setup')
  })

  it('explains a failed load and recovers on retry', async () => {
    let calls = 0
    mock({
      tree: () => {
        calls += 1
        return calls === 1 ? HttpResponse.json({ error: 'down' }, { status: 500 }) : HttpResponse.json(TREE)
      },
    })
    renderPage()
    expect(await screen.findByText("The consolidation didn't load")).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /retry|try again/i }))
    expect(await screen.findByRole('heading', { name: 'Direct (Scope 1) GHG emissions' })).toBeInTheDocument()
  })

  it('consolidates by equity, collapses the tree and switches disclosure', async () => {
    mock()
    renderPage()
    const table = await screen.findByRole('table', { name: 'Consolidation by entity' })
    // 1000 × 60% + 250 = 850 at group level
    const groupRow = within(table).getByText('Aeiforo Group').closest('tr') as HTMLElement
    expect(within(groupRow).getByText('850')).toBeInTheDocument()
    expect(within(table).getByText('Plant One')).toBeInTheDocument()
    expect(screen.getByText('1 of 2 approved')).toBeInTheDocument()

    await userEvent.click(within(table).getByRole('button', { name: 'Collapse East Subsidiary' }))
    expect(within(table).queryByText('Plant One')).not.toBeInTheDocument()

    const picker = screen.getByRole('complementary', { name: 'Disclosure to consolidate' })
    await userEvent.click(within(picker).getByRole('button', { name: /Energy indirect/ }))
    expect(await screen.findByRole('heading', { name: 'Energy indirect (Scope 2) GHG emissions' })).toBeInTheDocument()
    await waitFor(() => expect(screen.getByText('1 of 1 approved')).toBeInTheDocument())
    expect(screen.getByText('Every entity is approved for this disclosure')).toBeInTheDocument()
  })
})
