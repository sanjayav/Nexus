/**
 * /workflow/review and /workflow/approval (src/features/workflow/WorkflowQueue):
 * only items the server lets the caller decide are listed, oldest first; the
 * four-eyes chain shows where "you" sit; A passes and R returns (comment
 * required) from the keyboard; other frameworks are one toggle away; empty
 * and error states — against a mocked /api/org.
 */
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { http, HttpResponse } from 'msw'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { server } from '../server'
import { TestProviders } from '../providers'
import WorkflowQueue, { type QueueKind } from '../../features/workflow/WorkflowQueue'
import { FrameworkContext, getFramework } from '../../lib/frameworks'
import { RouteTableProvider } from '../../lib/RouteTableProvider'
import { SERVED_PATHS } from '../../app/routes'
import { setToken } from '../../lib/session'
import { SYSTEM_ROLES, type SystemRoleSlug } from '../../../shared/access'
import i18n from '../../i18n'

const GRI = getFramework('gri')!
const LIST = 'Items in this queue'
const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString()

let seq = 0
function wire(over: Record<string, unknown>) {
  seq++
  return {
    id: `a${seq}`,
    framework_id: 'gri',
    question_id: `q${seq}`,
    gri_code: `305-${seq}`,
    line_item: `Disclosure ${seq}`,
    line_item_zh: null,
    unit: 'tCO2e',
    entity_id: 'e1',
    assignee_email: 'maya@example.com',
    assignee_name: 'Maya Prasert',
    assignee_user_id: 'u1',
    entry_modes: ['Manual'],
    used_mode: 'Manual',
    due_date: '2099-03-31',
    status: 'submitted',
    value: '1200',
    comment: null,
    evidence_ids: [],
    response_type: 'numeric',
    narrative_body: null,
    period_id: 'p26',
    disclosure_position: null,
    assigned_by: 'admin',
    assigned_at: '2026-01-05T00:00:00Z',
    last_updated: hoursAgo(1),
    formula: null,
    submitted_at: hoursAgo(1),
    can_review: true,
    can_approve: false,
    ...over,
  }
}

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
]

interface Posted {
  action: string
  id?: string
  patch?: { status?: string; comment?: string }
}

/** A small server: decisions change the stored row, so the refetch after a decision sees them. */
function mockOrg(initial: Array<Record<string, unknown>> | 'error') {
  const posted: Posted[] = []
  const assignments = initial === 'error' ? ('error' as const) : initial.map((r) => ({ ...r }))
  server.use(
    http.get('/api/org', ({ request }) => {
      const view = new URL(request.url).searchParams.get('view')
      if (view === 'assignments') {
        return assignments === 'error'
          ? HttpResponse.json({ error: 'boom', code: 'server_error' }, { status: 500 })
          : HttpResponse.json(assignments)
      }
      if (view === 'entities') return HttpResponse.json(ENTITIES)
      if (view === 'anomaly-scan') return HttpResponse.json({ anomalies: [], total: 0 })
      return undefined
    }),
    http.post('/api/org', async ({ request }) => {
      const body = (await request.json()) as Posted
      if (body.action !== 'update-assignment') return undefined
      posted.push(body)
      const row = assignments === 'error' ? undefined : assignments.find((r) => r.id === body.id)
      if (row && body.patch?.status) row.status = body.patch.status
      return HttpResponse.json(row ?? null)
    }),
  )
  return posted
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

function renderQueue(kind: QueueKind) {
  return render(
    <MemoryRouter initialEntries={[`/workflow/${kind}`]}>
      <TestProviders>
        <RouteTableProvider paths={SERVED_PATHS}>
          <FrameworkContext.Provider
            value={{ active: GRI, setActive: () => {}, enabled: ['gri'], setEnabled: () => {} }}
          >
            <WorkflowQueue kind={kind} />
          </FrameworkContext.Provider>
        </RouteTableProvider>
      </TestProviders>
    </MemoryRouter>,
  )
}

/** The desktop list (the mobile strip carries the same label as a div). */
const queueNav = () => screen.getAllByRole('navigation', { name: LIST }).find((n) => n.tagName === 'NAV')!

beforeAll(() => {
  // jsdom has no layout; the list keeps the selected row in view.
  Element.prototype.scrollIntoView = vi.fn()
})

beforeEach(async () => {
  localStorage.clear()
  await i18n.changeLanguage('en')
})

describe('Review queue', () => {
  it('lists what I may decide, oldest first, and counts the rest as held back', async () => {
    signIn('subsidiary_lead')
    const newer = wire({ submitted_at: hoursAgo(3) })
    const older = wire({ submitted_at: hoursAgo(80) })
    const mine = wire({ can_review: false })
    mockOrg([newer, older, mine])
    renderQueue('review')
    const nav = await waitFor(() => queueNav())
    const rows = within(nav).getAllByRole('button')
    expect(rows.map((r) => r.textContent)).toEqual([
      expect.stringContaining(older.gri_code),
      expect.stringContaining(newer.gri_code),
    ])
    expect(within(rows[0]).getByText('3 days')).toBeInTheDocument()
    expect(screen.getByTestId('queue-held-back')).toHaveTextContent('1 more submission is waiting for someone else')
  })

  it('shows the four-eyes chain with the reviewer as the second pair of eyes', async () => {
    signIn('subsidiary_lead')
    mockOrg([wire({ approver_name: 'Priya Sharma' })])
    renderQueue('review')
    const chain = await screen.findByTestId('four-eyes')
    const steps = within(chain).getAllByRole('listitem')
    expect(steps.map((s) => s.getAttribute('data-state'))).toEqual(['done', 'you', 'next'])
    expect(steps[0]).toHaveTextContent('Maya Prasert')
    expect(steps[1]).toHaveTextContent('You')
    expect(steps[2]).toHaveTextContent('Priya Sharma')
    expect(screen.getByText('You are the second pair of eyes')).toBeInTheDocument()
  })

  it('A passes the selected figure to approval and moves to the next one', async () => {
    signIn('subsidiary_lead')
    const first = wire({ submitted_at: hoursAgo(10) })
    const second = wire({ submitted_at: hoursAgo(2) })
    const posted = mockOrg([first, second])
    renderQueue('review')
    await screen.findByTestId('four-eyes')
    await userEvent.keyboard('a')
    await waitFor(() =>
      expect(posted).toEqual([
        expect.objectContaining({ id: first.id, patch: expect.objectContaining({ status: 'reviewed' }) }),
      ]),
    )
    // The row leaves after the seal (its exit animation may still be running) and the neighbour is selected.
    expect(await within(queueNav()).findByText('1 item', {}, { timeout: 3000 })).toBeInTheDocument()
    const current = within(queueNav())
      .getAllByRole('button', { current: true })
      .map((r) => r.textContent)
    expect(current).toContainEqual(expect.stringContaining(second.gri_code))
  })

  it('R without a comment asks for one and saves nothing; with a comment it sends the figure back', async () => {
    signIn('subsidiary_lead')
    const a = wire({})
    const posted = mockOrg([a])
    renderQueue('review')
    await screen.findByTestId('four-eyes')
    await userEvent.keyboard('r')
    expect(await screen.findByText('Add a comment so the contributor knows what to fix.')).toBeInTheDocument()
    expect(posted).toHaveLength(0)
    await userEvent.type(screen.getByLabelText('Comment for this decision'), 'March invoice missing')
    await userEvent.click(screen.getByRole('button', { name: /Send back/ }))
    await waitFor(() =>
      expect(posted[0]).toMatchObject({ id: a.id, patch: { status: 'rejected', comment: 'March invoice missing' } }),
    )
  })

  it('points to items waiting in other frameworks and shows them on request', async () => {
    signIn('subsidiary_lead')
    mockOrg([wire({ framework_id: 'csrd' })])
    renderQueue('review')
    expect(await screen.findByText('Nothing waiting for review')).toBeInTheDocument()
    expect(screen.getByText(/1 more item is waiting for you outside/)).toBeInTheDocument()
    await act(() => userEvent.click(screen.getByRole('button', { name: 'Show all frameworks' })))
    expect(await screen.findByTestId('four-eyes')).toBeInTheDocument()
  })

  it('says the queue is empty only after it has loaded', async () => {
    signIn('subsidiary_lead')
    mockOrg([])
    renderQueue('review')
    expect(await screen.findByText('Nothing waiting for review')).toBeInTheDocument()
  })

  it('shows a retryable error when the queue cannot load', async () => {
    signIn('subsidiary_lead')
    mockOrg('error')
    renderQueue('review')
    expect(await screen.findByText("The queue didn't load")).toBeInTheDocument()
    expect(screen.queryByText('Nothing waiting for review')).toBeNull()
  })
})

describe('Approval queue', () => {
  it('the approver is the third pair of eyes after the named reviewer', async () => {
    signIn('group_sustainability_officer')
    mockOrg([
      wire({
        status: 'reviewed',
        can_review: false,
        can_approve: true,
        reviewer_name: 'David Chen',
        reviewed_at: hoursAgo(5),
      }),
    ])
    renderQueue('approval')
    const steps = within(await screen.findByTestId('four-eyes')).getAllByRole('listitem')
    expect(steps.map((s) => s.getAttribute('data-state'))).toEqual(['done', 'done', 'you'])
    expect(steps[1]).toHaveTextContent('David Chen')
    expect(screen.getByText('You are the third pair of eyes')).toBeInTheDocument()
    expect(document.querySelector('button[aria-keyshortcuts="A"]')).toHaveTextContent('Approve')
    expect(document.querySelector('button[aria-keyshortcuts="R"]')).toHaveTextContent('Return to reviewer')
  })
})
