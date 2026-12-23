/**
 * /my-tasks (src/features/tasks/MyTasks): the next action with the
 * reviewer's note, the stats strip as a filter, j/k + Enter, the ?open and
 * ?day deep links, the unassigned and error states — against a mocked
 * /api/org.
 */
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { http, HttpResponse } from 'msw'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { server } from '../server'
import { TestProviders } from '../providers'
import MyTasks from '../../features/tasks/MyTasks'
import { FrameworkContext, getFramework } from '../../lib/frameworks'
import { RouteTableProvider } from '../../lib/RouteTableProvider'
import { SERVED_PATHS } from '../../app/routes'
import { setToken } from '../../lib/session'
import { SYSTEM_ROLES } from '../../../shared/access'

const GRI = getFramework('gri')!
const pad = (n: number) => String(n).padStart(2, '0')
/** A local calendar day n days from today (deadlines are local dates). */
const day = (n: number) => {
  const d = new Date()
  d.setDate(d.getDate() + n)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** One assignment as /api/org?view=my-assignments sends it (snake_case wire). */
function wire(over: Record<string, unknown> & { id: string }) {
  return {
    framework_id: 'gri',
    question_id: `q-${over.id}`,
    gri_code: '305-1',
    line_item: 'Direct (Scope 1) GHG emissions',
    line_item_zh: null,
    unit: 'tCO2e',
    entity_id: 'e1',
    assignee_email: 'maya@example.com',
    assignee_name: 'Maya Prasert',
    assignee_user_id: 'u-data_contributor',
    entry_modes: ['Manual'],
    used_mode: null,
    due_date: day(20),
    status: 'not_started',
    value: null,
    comment: null,
    evidence_ids: [],
    response_type: 'numeric',
    narrative_body: null,
    period_id: null,
    disclosure_position: null,
    assigned_by: 'admin',
    assigned_at: '2026-01-05T00:00:00Z',
    last_updated: '2026-01-05T00:00:00Z',
    formula: null,
    ...over,
  }
}

const TASKS = [
  wire({
    id: 'r1',
    gri_code: '305-2',
    line_item: 'Indirect (Scope 2) GHG emissions',
    status: 'rejected',
    comment: 'March invoice missing',
    due_date: day(5),
  }),
  wire({ id: 'o1', gri_code: '303-3', line_item: 'Water withdrawal', due_date: day(-3) }),
  wire({
    id: 'w1',
    gri_code: '302-1',
    line_item: 'Energy consumption within the organization',
    status: 'in_progress',
    due_date: day(2),
  }),
  wire({ id: 's1', gri_code: '305-4', line_item: 'GHG emissions intensity', status: 'submitted', due_date: day(9) }),
]

function mockOrg(mine: unknown[] | 'error') {
  server.use(
    http.get('/api/org', ({ request }) => {
      const view = new URL(request.url).searchParams.get('view')
      if (view === 'my-assignments') {
        return mine === 'error'
          ? HttpResponse.json({ error: 'boom', code: 'server_error' }, { status: 500 })
          : HttpResponse.json(mine)
      }
      if (view === 'assignments') return HttpResponse.json(mine === 'error' ? [] : mine)
      if (view === 'entities') {
        return HttpResponse.json([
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
        ])
      }
      if (view === 'members' || view === 'periods' || view === 'comments' || view === 'saved-views')
        return HttpResponse.json([])
      return undefined
    }),
  )
}

function signInContributor() {
  setToken('test-token')
  localStorage.setItem(
    'aeiforo_auth_user',
    JSON.stringify({
      id: 'u-data_contributor',
      email: 'maya@example.com',
      name: 'Maya Prasert',
      role: 'SO',
      tenantId: 'o1',
      roles: ['data_contributor'],
      roleNames: ['Data Contributor'],
      permissions: [...SYSTEM_ROLES.data_contributor.permissions],
      primaryRole: 'data_contributor',
      homeRoute: '/',
      isPlatformOperator: false,
    }),
  )
}

function renderPage(path = '/my-tasks') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <TestProviders>
        <RouteTableProvider paths={SERVED_PATHS}>
          <FrameworkContext.Provider
            value={{ active: GRI, setActive: () => {}, enabled: ['gri'], setEnabled: () => {} }}
          >
            <MyTasks />
          </FrameworkContext.Provider>
        </RouteTableProvider>
      </TestProviders>
    </MemoryRouter>,
  )
}

/** A task row's header button, found by its GRI code (the row's accessible name starts with it). */
const row = (code: string) => screen.getByRole('button', { name: new RegExp(`^${code} `) })
const queryRow = (code: string) => screen.queryByRole('button', { name: new RegExp(`^${code} `) })

beforeAll(() => {
  // jsdom has no layout; the keyboard model scrolls the focused row into view.
  Element.prototype.scrollIntoView = () => {}
})

beforeEach(() => {
  signInContributor()
})

describe('MyTasks', () => {
  it('leads with the task sent back, quoting the reviewer, and states overdue in words', async () => {
    mockOrg(TASKS)
    renderPage()
    const lead = await screen.findByRole('region', { name: 'Your next action' })
    expect(await within(lead).findByText('Sent back to you')).toBeInTheDocument()
    expect(within(lead).getByText('Indirect (Scope 2) GHG emissions')).toBeInTheDocument()
    expect(within(lead).getByText('“March invoice missing”')).toBeInTheDocument()
    expect(within(lead).getByRole('button', { name: /Fix and resubmit/ })).toBeInTheDocument()
    expect(screen.getByText('1 overdue · 2 due this week · 4 in total')).toBeInTheDocument()
    // The overdue row says so in words, not only in colour.
    expect(row('303-3')).toHaveAccessibleName(/, overdue/)
    expect(within(row('303-3')).getByText('Overdue 3 days')).toBeInTheDocument()
  })

  it('filters the list from the stats strip', async () => {
    mockOrg(TASKS)
    renderPage()
    await screen.findByRole('region', { name: 'Your next action' })
    const strip = await screen.findByRole('toolbar', { name: 'Filter by status' })
    const overdue = within(strip).getByRole('button', { name: /Overdue/ })
    expect(row('302-1')).toBeInTheDocument()
    await userEvent.click(overdue)
    expect(overdue).toHaveAttribute('aria-pressed', 'true')
    await waitFor(() => expect(queryRow('302-1')).not.toBeInTheDocument())
    expect(row('303-3')).toBeInTheDocument()
  })

  it('moves with j / k and opens the focused task with Enter', async () => {
    mockOrg(TASKS)
    renderPage()
    await screen.findByRole('toolbar', { name: 'Filter by status' })
    const first = row('305-2')
    expect(first).toHaveAttribute('aria-expanded', 'false')
    await userEvent.keyboard('j')
    await userEvent.keyboard('{Enter}')
    await waitFor(() => expect(row('305-2')).toHaveAttribute('aria-expanded', 'true'))
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(row('305-2')).toHaveAttribute('aria-expanded', 'false'))
    await userEvent.keyboard('j')
    await userEvent.keyboard('{Enter}')
    await waitFor(() => expect(row('303-3')).toHaveAttribute('aria-expanded', 'true'))
  })

  it('opens the shortcuts dialog with ?', async () => {
    mockOrg(TASKS)
    renderPage()
    await screen.findByRole('toolbar', { name: 'Filter by status' })
    await userEvent.keyboard('?')
    expect(await screen.findByRole('dialog', { name: 'Keyboard shortcuts' })).toBeInTheDocument()
  })

  it('expands the task named by ?open', async () => {
    mockOrg(TASKS)
    renderPage('/my-tasks?open=w1')
    await waitFor(() => expect(row('302-1')).toHaveAttribute('aria-expanded', 'true'))
    expect(row('303-3')).toHaveAttribute('aria-expanded', 'false')
  })

  it('lists only the tasks due on the ?day, with a chip to clear it', async () => {
    mockOrg(TASKS)
    renderPage(`/my-tasks?day=${day(2)}`)
    const clear = await screen.findByRole('button', { name: 'Show every date' })
    expect(row('302-1')).toBeInTheDocument()
    expect(queryRow('303-3')).not.toBeInTheDocument()
    await userEvent.click(clear)
    expect(await screen.findByRole('button', { name: /^303-3 / })).toBeInTheDocument()
  })

  it('says so plainly when nothing is assigned', async () => {
    mockOrg([])
    renderPage()
    expect(await screen.findByText('Nothing is assigned to you yet')).toBeInTheDocument()
    expect(screen.queryByRole('toolbar', { name: 'Filter by status' })).not.toBeInTheDocument()
  })

  it('shows an error with retry and no invented status when tasks fail to load', async () => {
    mockOrg('error')
    renderPage()
    expect(await screen.findByText("Couldn't load your tasks")).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Retry|Try again/ })).toBeInTheDocument()
    expect(screen.queryByRole('toolbar', { name: 'Filter by status' })).not.toBeInTheDocument()
  })
})

describe('MyTasks: the publish step', () => {
  /** A report owner with nothing of their own to fill, in an organisation whose every assignment is approved. */
  function signInReportOwner() {
    setToken('test-token')
    localStorage.setItem(
      'aeiforo_auth_user',
      JSON.stringify({
        id: 'u-report_owner',
        email: 'ro@example.com',
        name: 'Oliver Grant',
        role: 'SO',
        tenantId: 'o1',
        roles: ['report_owner'],
        roleNames: ['Report Owner'],
        permissions: [...SYSTEM_ROLES.report_owner.permissions],
        primaryRole: 'report_owner',
        homeRoute: '/',
        isPlatformOperator: false,
      }),
    )
  }

  function mockCycle(reportState: string) {
    const entity = (id: string, type: string, parent: string | null) => ({
      id,
      parent_id: parent,
      type,
      name: id,
      code: null,
      country: null,
      equity: null,
      industry: null,
      created_at: '2026-01-01T00:00:00Z',
    })
    server.use(
      http.get('/api/org', ({ request }) => {
        const view = new URL(request.url).searchParams.get('view')
        if (view === 'my-assignments') return HttpResponse.json([])
        if (view === 'assignments')
          return HttpResponse.json([wire({ id: 'a1', status: 'approved' }), wire({ id: 'a2', status: 'approved' })])
        if (view === 'entities') return HttpResponse.json([entity('g1', 'group', null), entity('e1', 'plant', 'g1')])
        if (view === 'members')
          return HttpResponse.json([
            {
              id: 'm1',
              user_id: 'u-data_contributor',
              name: 'Maya Prasert',
              email: 'maya@example.com',
              role: 'FM',
              entity_id: 'e1',
              created_at: '2026-01-01T00:00:00Z',
            },
          ])
        if (view === 'periods' || view === 'comments' || view === 'saved-views') return HttpResponse.json([])
        return undefined
      }),
      http.get('/api/dashboard/home', () =>
        HttpResponse.json({
          persona: 'report_owner',
          generatedAt: '2026-06-01T08:00:00Z',
          locale: 'en',
          period: null,
          deadlines: [],
          unreadNotifications: 0,
          summary: {
            year: 2026,
            assignments: { total: 2, approved: 2, inReview: 0, open: 0, overdue: 0 },
            report: {
              reportId: 'r1',
              title: '2026',
              state: reportState,
              sections: { total: 4, final: 4, inReview: 0, returned: 0, stale: 0 },
              signatures: null,
            },
            lastPublished: null,
          },
        }),
      ),
    )
  }

  beforeEach(() => {
    signInReportOwner()
  })

  it('offers "publish" while everything is approved and the report is not published', async () => {
    mockCycle('locked')
    renderPage()
    expect(await screen.findByText('Everything is approved and ready to publish')).toBeInTheDocument()
  })

  it('stops offering "publish" once the report is published', async () => {
    mockCycle('published')
    renderPage()
    expect(await screen.findByText('Nothing is assigned to you yet')).toBeInTheDocument()
    await waitFor(() =>
      expect(screen.queryByText('Everything is approved and ready to publish')).not.toBeInTheDocument(),
    )
  })
})
