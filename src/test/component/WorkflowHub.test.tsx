/**
 * /workflow (src/features/workflow/Workflow): the open cycle by stage, the
 * review and approval queues (links only for those who may open them),
 * progress per entity, the widened, empty and error states — against a
 * mocked /api/org. Also the pure hub model.
 */
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { server } from '../server'
import { TestProviders } from '../providers'
import Workflow from '../../features/workflow/Workflow'
import { buildHub } from '../../features/workflow/hub/model'
import { FrameworkContext, getFramework } from '../../lib/frameworks'
import { RouteTableProvider } from '../../lib/RouteTableProvider'
import { SERVED_PATHS } from '../../app/routes'
import { setToken } from '../../lib/session'
import type { QuestionAssignment } from '../../lib/api/assignments'
import type { ReportingPeriod } from '../../lib/api/org'
import { SYSTEM_ROLES, type SystemRoleSlug } from '../../../shared/access'

const GRI = getFramework('gri')!
const PERIOD = {
  id: 'p26',
  framework_id: 'gri',
  year: 2026,
  label: 'FY 2026',
  status: 'active',
  start_date: '2026-01-01',
  end_date: '2026-12-31',
  submission_deadline: '2099-04-30',
  data_cutoff: null,
  locked_at: null,
  locked_by: null,
  published_at: null,
  published_by: null,
  publish_hash: null,
  notes: null,
  created_at: '2025-11-01T00:00:00Z',
}
const OLD_PERIOD = { ...PERIOD, id: 'p25', year: 2025, label: 'FY 2025', status: 'published' }

let seq = 0
function wire(over: Record<string, unknown>) {
  seq++
  return {
    id: `a${seq}`,
    framework_id: 'gri',
    question_id: `q${seq}`,
    gri_code: '305-1',
    line_item: `Disclosure ${seq}`,
    line_item_zh: null,
    unit: 'tCO2e',
    entity_id: 'e1',
    assignee_email: 'maya@example.com',
    assignee_name: 'Maya Prasert',
    assignee_user_id: 'u1',
    entry_modes: ['Manual'],
    used_mode: null,
    due_date: '2099-03-31',
    status: 'not_started',
    value: null,
    comment: null,
    evidence_ids: [],
    response_type: 'numeric',
    narrative_body: null,
    period_id: 'p26',
    disclosure_position: null,
    assigned_by: 'admin',
    assigned_at: '2026-01-05T00:00:00Z',
    last_updated: '2026-02-01T00:00:00Z',
    formula: null,
    ...over,
  }
}

const CYCLE = [
  wire({ status: 'not_started', entity_id: 'e2' }),
  wire({ status: 'not_started', entity_id: 'e2', due_date: '2020-01-31' }),
  wire({ status: 'in_progress', entity_id: 'e2' }),
  wire({ status: 'rejected', entity_id: 'e1' }),
  wire({
    status: 'submitted',
    line_item: 'Water withdrawal',
    submitted_at: '2026-03-02T00:00:00Z',
    reviewer_name: 'David Chen',
  }),
  wire({
    status: 'submitted',
    line_item: 'Energy consumption',
    submitted_at: '2026-03-01T00:00:00Z',
    reviewer_name: 'David Chen',
  }),
  wire({
    status: 'reviewed',
    line_item: 'GHG intensity',
    reviewed_at: '2026-03-03T00:00:00Z',
    approver_name: 'Priya Sharma',
  }),
  wire({ status: 'approved', entity_id: 'e1' }),
  // Last year's cycle: not counted.
  wire({ status: 'approved', period_id: 'p25' }),
]

const ENTITIES = [
  {
    id: 'e1',
    parent_id: null,
    type: 'plant',
    name: 'Plant A',
    code: null,
    country: null,
    equity: null,
    industry: null,
    created_at: '2026-01-01T00:00:00Z',
  },
  {
    id: 'e2',
    parent_id: null,
    type: 'plant',
    name: 'Plant B',
    code: null,
    country: null,
    equity: null,
    industry: null,
    created_at: '2026-01-01T00:00:00Z',
  },
]

function mockOrg(assignments: unknown[] | 'error') {
  server.use(
    http.get('/api/org', ({ request }) => {
      const view = new URL(request.url).searchParams.get('view')
      if (view === 'assignments') {
        return assignments === 'error'
          ? HttpResponse.json({ error: 'boom', code: 'server_error' }, { status: 500 })
          : HttpResponse.json(assignments)
      }
      if (view === 'periods') return HttpResponse.json([PERIOD, OLD_PERIOD])
      if (view === 'entities') return HttpResponse.json(ENTITIES)
      return undefined
    }),
  )
}

function signIn(role: SystemRoleSlug) {
  setToken('test-token')
  localStorage.setItem(
    'aeiforo_auth_user',
    JSON.stringify({
      id: `u-${role}`,
      email: `${role}@example.com`,
      name: 'Test User',
      role: 'SO',
      tenantId: 'o1',
      roles: [role],
      roleNames: [SYSTEM_ROLES[role].name],
      permissions: [...SYSTEM_ROLES[role].permissions],
      primaryRole: role,
      homeRoute: '/',
      isPlatformOperator: false,
    }),
  )
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/workflow']}>
      <TestProviders>
        <RouteTableProvider paths={SERVED_PATHS}>
          <FrameworkContext.Provider
            value={{ active: GRI, setActive: () => {}, enabled: ['gri'], setEnabled: () => {} }}
          >
            <Workflow />
          </FrameworkContext.Provider>
        </RouteTableProvider>
      </TestProviders>
    </MemoryRouter>,
  )
}

describe('Workflow hub', () => {
  it('shows the open cycle by stage, excluding earlier cycles', async () => {
    signIn('group_sustainability_officer')
    mockOrg(CYCLE)
    renderPage()
    expect(await screen.findByRole('heading', { level: 1, name: 'Workflow · FY2026' })).toBeInTheDocument()
    expect(screen.getByText('1 of 8 assigned disclosures is approved and ready for the report.')).toBeInTheDocument()
    expect(screen.getByText('1 overdue')).toBeInTheDocument()
    expect(screen.getByText('1 sent back')).toBeInTheDocument()
    const stages = within(screen.getByRole('list', { name: 'Assignments by stage' })).getAllByRole('listitem')
    expect(stages.map((li) => li.textContent)).toEqual([
      expect.stringMatching(/^Not started2/),
      expect.stringMatching(/^In progress1/),
      expect.stringMatching(/^Sent back1/),
      expect.stringMatching(/^Submitted2.*Open queue/),
      expect.stringMatching(/^Reviewed1.*Open queue/),
      expect.stringMatching(/^Approved1/),
    ])
    // The default questionnaire has two group items; none of them is assigned here.
    expect(await screen.findByText('2 of 2 group disclosures have no one assigned yet.')).toBeInTheDocument()
  })

  it('lists who is waiting, oldest first, with queue links for an approver', async () => {
    signIn('group_sustainability_officer')
    mockOrg(CYCLE)
    renderPage()
    const review = await screen.findByRole('region', { name: 'Review queue' })
    const items = within(review).getAllByRole('listitem')
    expect(items[0]).toHaveTextContent('Energy consumption')
    expect(items[1]).toHaveTextContent('Water withdrawal')
    expect(items[0]).toHaveTextContent('With David Chen')
    expect(within(review).getByRole('link', { name: /Open review queue/ })).toHaveAttribute('href', '/workflow/review')
    const approval = screen.getByRole('region', { name: 'Approval queue' })
    expect(within(approval).getByText('With Priya Sharma')).toBeInTheDocument()
    expect(within(approval).getByRole('link', { name: /Open approval queue/ })).toHaveAttribute(
      'href',
      '/workflow/approval',
    )
    expect(screen.getByRole('button', { name: 'Review queue' })).toBeInTheDocument()
  })

  it('offers no queue links to someone who cannot review or approve', async () => {
    signIn('data_contributor')
    mockOrg(CYCLE)
    renderPage()
    const review = await screen.findByRole('region', { name: 'Review queue' })
    expect(within(review).getByText('Handled by reviewers')).toBeInTheDocument()
    expect(
      screen.queryByRole('link', { name: /Open review queue|Open approval queue|Open queue/ }),
    ).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Review queue' })).not.toBeInTheDocument()
  })

  it('ranks entities least finished first', async () => {
    signIn('group_sustainability_officer')
    mockOrg(CYCLE)
    renderPage()
    const table = await screen.findByRole('table')
    const rows = within(table).getAllByRole('row').slice(1)
    expect(rows[0]).toHaveTextContent('Plant B')
    expect(rows[0]).toHaveTextContent('0 of 3')
    expect(rows[1]).toHaveTextContent('Plant A')
    expect(rows[1]).toHaveTextContent('1 of 5')
  })

  it('shows every framework, and says so, when the active one has nothing assigned', async () => {
    signIn('group_sustainability_officer')
    mockOrg([wire({ framework_id: 'csrd-e1', period_id: null, status: 'submitted' })])
    renderPage()
    expect(
      await screen.findByText(
        `Nothing is assigned in ${GRI.code}, so the cycle of every framework you report on is shown.`,
      ),
    ).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'Workflow' })).toBeInTheDocument()
  })

  it('shows the empty state with an assign action for admins', async () => {
    signIn('platform_admin')
    mockOrg([])
    renderPage()
    expect(await screen.findByText(`Nothing is assigned in ${GRI.code} yet`)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Assign disclosures' })).toHaveAttribute('href', '/admin/assignments')
  })

  it('shows an error with retry when assignments fail to load', async () => {
    signIn('group_sustainability_officer')
    mockOrg('error')
    renderPage()
    expect(await screen.findByText('Unable to load workflow')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Retry|Try again/ })).toBeInTheDocument()
  })
})

describe('buildHub', () => {
  const asg = (over: Partial<QuestionAssignment>): QuestionAssignment => ({
    id: 'x',
    framework_id: 'gri',
    questionId: 'q',
    gri_code: '305-1',
    line_item: 'L',
    entityId: 'e1',
    assigneeId: null,
    assigneeName: 'A',
    assigneeEmail: 'a@example.com',
    entry_modes: ['Manual'],
    due_date: null,
    assigned_by: 'admin',
    assigned_at: '2026-01-01T00:00:00Z',
    status: 'not_started',
    period_id: 'p26',
    ...over,
  })

  it('counts the open cycle only and orders the queues oldest first', () => {
    const model = buildHub(
      [
        asg({ id: '1', status: 'approved' }),
        asg({ id: '2', status: 'submitted', submitted_at: '2026-03-05T00:00:00Z' }),
        asg({ id: '3', status: 'submitted', submitted_at: '2026-03-01T00:00:00Z' }),
        asg({ id: '4', status: 'rejected', due_date: '2020-01-01' }),
        asg({ id: '5', status: 'approved', period_id: 'p25' }),
      ],
      [PERIOD, OLD_PERIOD] as ReportingPeriod[],
      ['gri'],
    )
    expect(model.total).toBe(4)
    expect(model.year).toBe(2026)
    expect(model.counts).toMatchObject({ approved: 1, submitted: 2, returned: 1 })
    expect(model.approvedPct).toBe(25)
    expect(model.overdue).toBe(1)
    expect(model.reviewQueue.map((a) => a.id)).toEqual(['3', '2'])
  })
})
