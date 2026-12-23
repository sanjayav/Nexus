/**
 * Persona homes (src/features/home): one render per persona against a mocked
 * GET /api/dashboard/home. Each test checks the persona's headline, its
 * primary block, and that EVERY rendered link leads to a served route the
 * persona's permissions open (no dead ends, no access-denied pages).
 */
import { render, screen, within, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { http, HttpResponse } from 'msw'
import { server } from '../server'
import i18n from '../../i18n'
import { TestProviders } from '../providers'
import MyDay from '../../features/home/MyDay'
import { canOpen, compileRoutes } from '../../lib/routeAccess'
import { RouteTableProvider } from '../../lib/RouteTableProvider'
import { SERVED_PATHS } from '../../app/routes'

const SERVED = compileRoutes(SERVED_PATHS)
import { SYSTEM_ROLES, type SystemRoleSlug } from '../../../shared/access'
import { homePersona, type HomeResponse, type HomeItem, type HeatRow } from '../../../shared/home'
import { setToken } from '../../lib/session'

const TODAY = new Date().toISOString().slice(0, 10)
const addDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10)

function item(over: Partial<HomeItem> = {}): HomeItem {
  return {
    id: over.id ?? 'a1',
    frameworkId: 'gri',
    code: '305-1',
    label: 'Direct (Scope 1) GHG emissions',
    entityName: 'Plant A',
    status: 'in_progress',
    dueDate: addDays(3),
    overdue: false,
    returnNote: null,
    returnedBy: null,
    assigneeName: 'Maya',
    ageHours: null,
    evidenceCount: 0,
    ...over,
  }
}
const counts = (o: Partial<HeatRow['counts']> = {}) => ({
  not_started: 0,
  in_progress: 0,
  rejected: 0,
  submitted: 0,
  reviewed: 0,
  approved: 0,
  ...o,
})

function payload(role: SystemRoleSlug, extra: Partial<HomeResponse>): HomeResponse {
  return {
    persona: homePersona({ primaryRole: role, permissions: [...SYSTEM_ROLES[role].permissions] }),
    generatedAt: `${TODAY}T08:00:00.000Z`,
    locale: 'en',
    period: {
      id: 'p1',
      label: '2026',
      year: 2026,
      frameworkId: 'gri',
      status: 'active',
      submissionDeadline: addDays(40),
      daysLeft: 40,
    },
    deadlines: [
      { kind: 'internal', title: null, date: addDays(40), daysLeft: 40 },
      { kind: 'exchange', title: 'SSE / SZSE / BSE sustainability report', date: addDays(176), daysLeft: 176 },
    ],
    unreadNotifications: 2,
    ...extra,
  }
}

function signIn(role: SystemRoleSlug, name = 'Test User') {
  const perms = [...SYSTEM_ROLES[role].permissions]
  setToken('test-token')
  localStorage.setItem(
    'aeiforo_auth_user',
    JSON.stringify({
      id: 'u-' + role,
      email: `${role}@example.com`,
      name,
      role: 'SO',
      tenantId: 'o1',
      roles: [role],
      roleNames: [SYSTEM_ROLES[role].name],
      permissions: perms,
      primaryRole: role,
      homeRoute: '/',
      isPlatformOperator: role === 'platform_operator',
    }),
  )
  return perms
}

function renderHome(body: HomeResponse) {
  server.use(http.get('/api/dashboard/home', () => HttpResponse.json(body)))
  return render(
    <MemoryRouter>
      <TestProviders>
        <RouteTableProvider paths={SERVED_PATHS}>
          <MyDay />
        </RouteTableProvider>
      </TestProviders>
    </MemoryRouter>,
  )
}

/** Waits for the home payload to render, then returns the persona title (the line under the greeting). */
async function loaded() {
  await waitFor(() => expect(document.querySelector('[aria-busy="true"]')).toBeNull())
  return screen.getByTestId('home-persona-title')
}

const block = (id: string) => document.querySelector<HTMLElement>(`[data-home-block="${id}"]`)!
/** The persona's blocks below the lead (next action, runway, executive numbers). */
const bodyBlocks = () =>
  [...document.querySelectorAll('[data-home-block]')]
    .map((b) => b.getAttribute('data-home-block'))
    .filter((k) => !['ask', 'next', 'deadlines', 'executive'].includes(k ?? ''))

/** Every <a href> on the page is a served route that these permissions open. */
function expectNoDeadLinks(perms: string[]) {
  const links = screen.queryAllByRole('link')
  for (const a of links) {
    const href = a.getAttribute('href') ?? ''
    expect(canOpen(SERVED, perms, href), `link ${href} must be openable`).toBe(true)
  }
}

beforeEach(async () => {
  localStorage.clear()
  await i18n.changeLanguage('en')
})

describe('persona homes', () => {
  it('contributor: mine only, returned items first with the reviewer note', async () => {
    const perms = signIn('data_contributor', 'Maya Prasert')
    renderHome(
      payload('data_contributor', {
        mine: {
          counts: { open: 3, returned: 1, overdue: 1, dueThisWeek: 1, awaitingReview: 2, approved: 4, total: 9 },
          items: [
            item({
              id: 'r1',
              status: 'rejected',
              code: '305-2',
              label: 'Indirect (Scope 2)',
              returnNote: 'March invoice missing',
              returnedBy: 'David Chen',
            }),
            item({ id: 'o1', overdue: true, dueDate: addDays(-2), code: '303-3', label: 'Water withdrawal' }),
            item({ id: 'w1', dueDate: addDays(2), code: '302-1', label: 'Energy consumption' }),
          ],
        },
      }),
    )
    expect(await loaded()).toHaveTextContent('My to-dos')
    expect(screen.getByText(/, Maya$/)).toBeInTheDocument()
    // The one thing to do next: the returned item, with the reviewer's note.
    const next = block('next')
    expect(next).toHaveAttribute('data-next', 'fix')
    expect(within(next).getByText('305-2 Indirect (Scope 2)')).toBeInTheDocument()
    expect(within(next).getByText('David Chen: March invoice missing')).toBeInTheDocument()
    expect(within(next).getByRole('link', { name: /Fix/ })).toHaveAttribute('href', '/my-tasks?open=r1')
    // The rest of the work is listed once, in "My to-dos" below, not again under the next step.
    expect(within(next).queryByRole('list', { name: 'Also waiting' })).toBeNull()
    expect(within(next).queryByText(/Water withdrawal/)).toBeNull()
    expect(within(block('home-mine')).getAllByText('Water withdrawal')).toHaveLength(1)
    expect(screen.getAllByText('Energy consumption')).toHaveLength(1)
    // Runway: days to the internal deadline and the exchange filing.
    const runway = block('deadlines')
    expect(runway.querySelector('[data-deadline="exchange"]')).toHaveTextContent(
      'SSE / SZSE / BSE sustainability report',
    )
    const groups = within(block('home-mine')).getAllByRole('group')
    expect(groups[0]).toHaveAttribute('data-group', 'returned')
    expect(within(groups[0]).getByText('David Chen: March invoice missing')).toBeInTheDocument()
    expect(within(groups[0]).getByRole('link', { name: 'Fix' })).toHaveAttribute('href', '/my-tasks?open=r1')
    expect(screen.queryByRole('heading', { name: 'Awaiting my review' })).toBeNull()
    expectNoDeadLinks(perms)
  })

  it('contributor with nothing assigned gets the designed empty state', async () => {
    signIn('data_contributor')
    renderHome(
      payload('data_contributor', {
        mine: {
          counts: { open: 0, returned: 0, overdue: 0, dueThisWeek: 0, awaitingReview: 0, approved: 0, total: 0 },
          items: [],
        },
      }),
    )
    expect(await screen.findByText('Nothing to do right now')).toBeInTheDocument()
    expect(block('next')).toHaveAttribute('data-next', 'clear')
  })

  it('reviewer: queue with ageing, own submissions excluded', async () => {
    const perms = signIn('subsidiary_lead')
    renderHome(
      payload('subsidiary_lead', {
        review: {
          stage: 'review',
          count: 2,
          excludedOwn: 1,
          ageBuckets: { under2d: 1, d2to7: 0, over7d: 1 },
          items: [
            item({ id: 'q1', status: 'submitted', ageHours: 200 }),
            item({ id: 'q2', status: 'submitted', ageHours: 5 }),
          ],
        },
        progress: {
          orgWide: false,
          byFramework: [{ key: 'gri', label: 'gri', counts: counts({ submitted: 2 }), overdue: 0, total: 2 }],
          byEntity: [],
          overdueByOwner: [],
        },
        summary: undefined,
      }),
    )
    expect(await loaded()).toHaveTextContent('Awaiting my review')
    // "Needs you" is the one list of the queue: title, late count, each
    // submission once with its waiting time, the four-eyes note and the link.
    const next = block('next')
    expect(next).toHaveAttribute('data-next', 'review')
    expect(within(next).getByText('2 submissions are waiting for your review')).toBeInTheDocument()
    expect(within(next).getByText('1 has waited over a week')).toBeInTheDocument()
    const rows = within(within(next).getByRole('list', { name: 'Also waiting' })).getAllByRole('listitem')
    expect(rows).toHaveLength(2)
    expect(rows[0]).toHaveTextContent('Waiting 8 days')
    expect(within(next).getByText('1 item you prepared is excluded (four-eyes).')).toBeInTheDocument()
    expect(within(next).getByRole('link', { name: /Open review queue/ })).toHaveAttribute('href', '/workflow/review')
    // Nothing is listed twice: no second queue block, one waiting age, one link, one note.
    expect(screen.queryByRole('region', { name: 'Awaiting my review' })).toBeNull()
    expect(bodyBlocks()).not.toContain('home-review')
    expect(screen.getAllByText('Waiting 8 days')).toHaveLength(1)
    expect(screen.getAllByRole('link', { name: /Open review queue/ })).toHaveLength(1)
    expect(screen.getAllByText('1 item you prepared is excluded (four-eyes).')).toHaveLength(1)
    expect(screen.getByText('Only the units you are responsible for.')).toBeInTheDocument()
    expectNoDeadLinks(perms)
  })

  it('approver: approval queue first', async () => {
    const perms = signIn('group_sustainability_officer')
    renderHome(
      payload('group_sustainability_officer', {
        approval: {
          stage: 'approval',
          count: 1,
          excludedOwn: 0,
          ageBuckets: { under2d: 1, d2to7: 0, over7d: 0 },
          items: [item({ status: 'reviewed', ageHours: 3 })],
        },
        review: {
          stage: 'review',
          count: 0,
          excludedOwn: 0,
          ageBuckets: { under2d: 0, d2to7: 0, over7d: 0 },
          items: [],
        },
      }),
    )
    expect(await loaded()).toHaveTextContent('Awaiting my approval')
    expect(block('next')).toHaveAttribute('data-next', 'approval')
    expect(within(block('next')).getByRole('link', { name: /Open approval queue/ })).toHaveAttribute(
      'href',
      '/workflow/approval',
    )
    expect(within(block('next')).getAllByRole('listitem')).toHaveLength(1)
    // The approval queue is listed once, under "Needs you"; the empty review queue keeps its block.
    expect(bodyBlocks()).not.toContain('home-approval')
    expect(bodyBlocks()[0]).toBe('home-review')
    expect(screen.getByRole('region', { name: 'Awaiting my review' })).toHaveTextContent(
      'No submissions awaiting review',
    )
    expectNoDeadLinks(perms)
  })

  it('report owner: deadlines incl. exchange, heat-maps, overdue by owner with 催办', async () => {
    const perms = signIn('report_owner')
    let chased = 0
    server.use(
      http.post('/api/org', async ({ request }) => {
        const b = (await request.json()) as { action: string }
        if (b.action === 'chase-assignment') {
          chased++
          return HttpResponse.json({ ok: true, recipients: ['maya@example.com'] })
        }
        return HttpResponse.json({ error: 'unexpected' }, { status: 400 })
      }),
    )
    renderHome(
      payload('report_owner', {
        progress: {
          orgWide: true,
          byFramework: [
            {
              key: 'gri',
              label: 'gri',
              counts: counts({ approved: 5, in_progress: 3, rejected: 1 }),
              overdue: 2,
              total: 9,
            },
          ],
          byEntity: [
            { key: 'e1', label: 'Plant A', counts: counts({ approved: 2, not_started: 1 }), overdue: 1, total: 3 },
          ],
          overdueByOwner: [
            {
              userId: 'u9',
              email: 'maya@example.com',
              name: 'Maya Prasert',
              count: 2,
              oldestDue: addDays(-5),
              assignmentIds: ['x1', 'x2'],
              lastChasedAt: null,
            },
          ],
        },
        summary: {
          year: 2026,
          assignments: { total: 9, approved: 5, inReview: 0, open: 4, overdue: 2 },
          report: null,
          lastPublished: null,
        },
      }),
    )
    expect(await loaded()).toHaveTextContent('Reporting cycle')
    expect(block('next')).toHaveAttribute('data-next', 'chase')
    expect(within(block('next')).getByRole('button', { name: /See who is late/ })).toBeInTheDocument()
    expect(block('home-overdue')).not.toBeNull()
    const deadlines = screen.getByRole('list', { name: 'Deadlines' })
    expect(within(deadlines).getByText('SSE / SZSE / BSE sustainability report')).toBeInTheDocument()
    expect(within(deadlines).getByText('176 days left')).toBeInTheDocument()
    expect(document.querySelector('[data-heatmap="heat-framework"]')).not.toBeNull()
    expect(document.querySelector('[data-heatmap="heat-entity"]')).not.toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Send a reminder to Maya Prasert' }))
    await waitFor(() => expect(chased).toBe(2))
    expect(await screen.findByRole('button', { name: 'Send a reminder to Maya Prasert' })).toBeDisabled()
    expectNoDeadLinks(perms)
  })

  it('tenant admin: setup checklist and access health', async () => {
    const perms = signIn('platform_admin')
    renderHome(
      payload('platform_admin', {
        setup: {
          completed: 3,
          total: 7,
          readyForKickoff: false,
          kickoffAt: null,
          steps: [
            { key: 'profile', done: true },
            { key: 'entities', done: true },
            { key: 'period', done: true },
            { key: 'roles', done: false },
            { key: 'invite', done: false },
            { key: 'assign', done: false },
            { key: 'kickoff', done: false },
          ],
        },
        access: {
          users: { total: 6, active: 5, inactive: 1, withoutRole: 1 },
          admins: 1,
          invites: { pending: 2, expired: 1 },
          unassignedItems: 12,
          entities: 9,
          enabledFrameworks: 2,
        },
      }),
    )
    expect(await loaded()).toHaveTextContent('Organisation setup and access')
    expect(block('next')).toHaveAttribute('data-next', 'setup')
    expect(within(block('next')).getByRole('link', { name: /Continue setup/ })).toHaveAttribute('href', '/setup')
    expect(within(block('home-setup')).getByText('3 of 7 steps done')).toBeInTheDocument()
    expect(screen.getByRole('note')).toHaveTextContent('only one administrator')
    expect(document.querySelector('[data-tile="invites"]')).toHaveTextContent('1 expired')
    expectNoDeadLinks(perms)
  })

  it('tenant admin: a cycle started with steps still open is not called complete', async () => {
    signIn('platform_admin')
    renderHome(
      payload('platform_admin', {
        setup: {
          completed: 6,
          total: 7,
          readyForKickoff: true,
          kickoffAt: '2026-12-01T02:00:00Z',
          steps: [
            { key: 'profile', done: true },
            { key: 'entities', done: true },
            { key: 'period', done: true },
            { key: 'roles', done: true },
            { key: 'invite', done: false },
            { key: 'assign', done: true },
            { key: 'kickoff', done: true },
          ],
        },
        access: {
          users: { total: 6, active: 6, inactive: 0, withoutRole: 0 },
          admins: 2,
          invites: { pending: 0, expired: 0 },
          unassignedItems: 0,
          entities: 9,
          enabledFrameworks: 2,
        },
      }),
    )
    expect(await loaded()).toHaveTextContent('Organisation setup and access')
    const card = block('home-setup')
    expect(card).toHaveTextContent('6 of 7 setup steps are done')
    expect(card).not.toHaveTextContent('Setup is complete')
    expect(within(card).getByRole('link', { name: /Continue setup/ })).toHaveAttribute('href', '/setup')
  })

  it('section author: my chapters, returned first, stale flag', async () => {
    const perms = signIn('section_author')
    renderHome(
      payload('section_author', {
        chapters: [
          {
            id: 's1',
            reportId: 'r1',
            reportTitle: '2026 report',
            number: '3.1',
            title: 'Climate',
            status: 'returned',
            dueDate: addDays(-1),
            overdue: true,
            stale: true,
            returnNote: 'Use the approved Scope 2 figure',
            role: 'owner',
          },
          {
            id: 's2',
            reportId: 'r1',
            reportTitle: '2026 report',
            number: '3.2',
            title: 'Water',
            status: 'drafting',
            dueDate: addDays(9),
            overdue: false,
            stale: false,
            returnNote: null,
            role: 'owner',
          },
        ],
      }),
    )
    expect(await loaded()).toHaveTextContent('My chapters')
    const next = block('next')
    expect(next).toHaveAttribute('data-next', 'chapter')
    expect(within(next).getByText('3.1 Climate')).toBeInTheDocument()
    const chapters = block('home-chapters')
    expect(within(chapters).getByText('Cited data changed')).toBeInTheDocument()
    expect(within(chapters).getByText('Use the approved Scope 2 figure')).toBeInTheDocument()
    expectNoDeadLinks(perms)
  })

  it('board signatory: awaiting my signature + plain-language summary', async () => {
    const perms = signIn('board_signatory', 'Helen Ward')
    renderHome(
      payload('board_signatory', {
        signatures: [
          {
            reportId: 'r1',
            reportTitle: '2026 Sustainability Report',
            versionId: 'v1',
            versionLabel: 'v1.0-rc1',
            contentHash: 'sha256:abcdef0123456789abcdef',
            frozenAt: `${TODAY}T07:00:00Z`,
            signed: 1,
            required: 2,
            signedByMe: false,
          },
        ],
        summary: {
          year: 2026,
          assignments: { total: 10, approved: 8, inReview: 1, open: 1, overdue: 0 },
          report: {
            reportId: 'r1',
            title: '2026',
            state: 'pending_signoff',
            sections: { total: 21, final: 21, inReview: 0, returned: 0, stale: 0 },
            signatures: { required: 2, signed: 1 },
          },
          lastPublished: null,
        },
      }),
    )
    expect(await loaded()).toHaveTextContent('Awaiting my signature')
    const lead = block('executive')
    expect(lead).toHaveTextContent('8 of 10 figures')
    expect(lead).toHaveTextContent('1 / 2')
    expect(block('next')).toHaveAttribute('data-next', 'sign')
    expect(within(block('next')).getByRole('link', { name: /Review and sign/ })).toHaveAttribute(
      'href',
      '/reports/r1?panel=signoff',
    )
    expect(within(block('home-signatures')).getByText('1 of 2 signed', { exact: false })).toBeInTheDocument()
    const summary = document.querySelector('[data-summary]')!
    expect(summary).toHaveTextContent('The 2026 report is on schedule.')
    expect(summary).toHaveTextContent('8 of 10 figures are approved')
    expect(summary).toHaveTextContent('The report draft has 21 of 21 chapters final.')
    expect(summary).not.toHaveTextContent('Nothing needs your decision')
    expectNoDeadLinks(perms)
  })

  it('board signatory with nothing to sign is told so', async () => {
    signIn('board_signatory')
    renderHome(
      payload('board_signatory', {
        signatures: [],
        summary: {
          year: 2026,
          assignments: { total: 0, approved: 0, inReview: 0, open: 0, overdue: 0 },
          report: null,
          lastPublished: null,
        },
      }),
    )
    await loaded()
    // One calm action instead of an empty signatures card.
    expect(block('next')).toHaveAttribute('data-next', 'report')
    expect(block('home-signatures')).toBeNull()
    expect(document.querySelector('[data-summary]')).toHaveTextContent('Nothing needs your decision right now.')
  })

  it('external auditor: evidence coverage, published versions with verify links', async () => {
    const perms = signIn('auditor')
    renderHome(
      payload('auditor', {
        auditor: {
          approved: 40,
          approvedWithEvidence: 30,
          published: [
            {
              id: 'ra1',
              version: 2,
              frameworkId: 'gri',
              publishedAt: `${TODAY}T07:00:00Z`,
              verificationToken: 'tok123',
              assuranceStatus: 'pending',
            },
          ],
          assuranceOpen: 1,
        },
        summary: {
          year: 2026,
          assignments: { total: 40, approved: 40, inReview: 0, open: 0, overdue: 0 },
          report: null,
          lastPublished: { version: 2, publishedAt: `${TODAY}T07:00:00Z`, verificationToken: 'tok123' },
        },
      }),
    )
    expect(await loaded()).toHaveTextContent('Assurance review')
    expect(block('next')).toHaveAttribute('data-next', 'assurance')
    expect(within(block('home-auditor')).getByText('75%')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Verify/ })).toHaveAttribute('href', '/verify/tok123')
    expectNoDeadLinks(perms)
  })

  it('platform operator: tenant counts only', async () => {
    signIn('platform_operator')
    renderHome({
      ...payload('platform_operator', {}),
      persona: 'operator',
      period: null,
      deadlines: [],
      unreadNotifications: null,
      operator: { tenants: { total: 3, active: 2, suspended: 1, byRegion: { us: 2, cn: 1 } } },
    })
    expect(await loaded()).toHaveTextContent('Platform overview')
    expect(block('next')).toBeNull()
    expect(document.querySelector('[data-region="cn"]')).toHaveTextContent('Mainland China (Alibaba Cloud Shanghai)1')
  })

  it('renders in Chinese with the zh copy', async () => {
    await i18n.changeLanguage('zh')
    signIn('data_contributor', '刘洋')
    renderHome(
      payload('data_contributor', {
        locale: 'zh',
        mine: {
          counts: { open: 1, returned: 1, overdue: 0, dueThisWeek: 0, awaitingReview: 0, approved: 0, total: 1 },
          items: [item({ status: 'rejected', returnNote: '缺少 3 月电费发票', returnedBy: '李明轩' })],
        },
      }),
    )
    expect(await loaded()).toHaveTextContent('我的待办')
    expect(within(block('next')).getByText('李明轩：缺少 3 月电费发票')).toBeInTheDocument()
    expect(within(block('home-mine')).getByText('李明轩：缺少 3 月电费发票')).toBeInTheDocument()
    expect(screen.getByText(/刘洋/)).toBeInTheDocument()
  })

  it('shows a retryable error state when the home cannot load', async () => {
    signIn('data_contributor')
    server.use(http.get('/api/dashboard/home', () => HttpResponse.json({ error: 'boom' }, { status: 500 })))
    render(
      <MemoryRouter>
        <TestProviders>
          <RouteTableProvider paths={SERVED_PATHS}>
            <MyDay />
          </RouteTableProvider>
        </TestProviders>
      </MemoryRouter>,
    )
    expect(await screen.findByText('Your home page could not load')).toBeInTheDocument()
  })
})
