/**
 * The review queue's report segments (src/features/workflow/WorkflowQueue with
 * kind "sections" / "signatures", routes /workflow/sections and
 * /workflow/signatures): what waits for the caller comes first, each row
 * links into the report where the decision is made, and the lists are honest
 * about loading, empty and error.
 */
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { http, HttpResponse } from 'msw'
import { server } from '../server'
import { TestProviders } from '../providers'
import WorkflowQueue, { type QueueSegment } from '../../features/workflow/WorkflowQueue'
import { RouteTableProvider } from '../../lib/RouteTableProvider'
import { SERVED_PATHS } from '../../app/routes'
import { setToken } from '../../lib/session'

function signIn(permissions: string[]) {
  setToken('test-token')
  const user = { id: 'u1', email: 'u@example.com', name: 'U', role: 'SO', tenantId: 'o1', orgId: 'o1', permissions }
  localStorage.setItem('aeiforo_auth_user', JSON.stringify(user))
  server.use(http.get('/api/auth/me', () => HttpResponse.json(user)))
}

function home(body: Record<string, unknown> | null) {
  server.use(
    http.get('/api/dashboard/home', () =>
      body
        ? HttpResponse.json({
            persona: 'author',
            generatedAt: '2026-07-02T08:00:00.000Z',
            locale: 'en',
            period: null,
            deadlines: [],
            unreadNotifications: 0,
            ...body,
          })
        : HttpResponse.json({ error: 'boom' }, { status: 500 }),
    ),
  )
}

const chapter = (over: Record<string, unknown>) => ({
  id: 'c1',
  reportId: 'r1',
  reportTitle: 'Sustainability report 2026',
  number: '1',
  title: 'Governance',
  status: 'drafting',
  dueDate: '2026-08-01',
  overdue: false,
  stale: false,
  returnNote: null,
  role: 'owner',
  ...over,
})

function renderQueue(kind: QueueSegment) {
  return render(
    <MemoryRouter>
      <TestProviders>
        <RouteTableProvider paths={SERVED_PATHS}>
          <WorkflowQueue kind={kind} />
        </RouteTableProvider>
      </TestProviders>
    </MemoryRouter>,
  )
}

describe('report sections segment', () => {
  it('puts sections that need the caller first and links each into the report', async () => {
    signIn(['dashboard.view', 'reports.view', 'reports.author'])
    home({
      chapters: [
        chapter({ id: 'c-final', number: '1', title: 'About this report', status: 'final' }),
        chapter({ id: 'c-draft', number: '2', title: 'Governance', status: 'drafting' }),
        chapter({ id: 'c-rev', number: '3', title: 'Climate', status: 'in_review', role: 'reviewer' }),
        chapter({
          id: 'c-back',
          number: '4',
          title: 'Supply chain',
          status: 'returned',
          returnNote: 'Add the 2025 baseline',
        }),
      ],
    })
    renderQueue('sections')
    expect(await screen.findByRole('heading', { level: 1, name: 'Report sections' })).toBeInTheDocument()
    const rows = await screen.findAllByRole('listitem')
    expect(rows.map((r) => r.querySelector('p')?.textContent)).toEqual([
      '3 Climate',
      '4 Supply chain',
      '2 Governance',
      '1 About this report',
    ])
    expect(within(rows[0]).getByRole('link', { name: 'Review' })).toHaveAttribute('href', '/reports/r1?section=c-rev')
    expect(within(rows[1]).getByRole('link', { name: 'Write' })).toHaveAttribute('href', '/reports/r1?section=c-back')
    expect(within(rows[1]).getByText('“Add the 2025 baseline”')).toBeInTheDocument()
    expect(within(rows[1]).getByText('Returned')).toBeInTheDocument()
    expect(within(rows[3]).getByText('Final')).toBeInTheDocument()
  })

  it('says so when no section is assigned, and when the list fails to load', async () => {
    signIn(['dashboard.view', 'reports.view', 'reports.author'])
    home({ chapters: [] })
    const first = renderQueue('sections')
    expect(await screen.findByText('No chapters assigned to you')).toBeInTheDocument()
    first.unmount()
    home(null)
    renderQueue('sections')
    expect(await screen.findByText('This list did not load')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /try again|retry/i })).toBeInTheDocument()
  })
})

describe('signatures segment', () => {
  const signature = (over: Record<string, unknown>) => ({
    reportId: 'r1',
    reportTitle: 'Sustainability report 2026',
    versionId: 'v2',
    versionLabel: 'Candidate 2',
    contentHash: '9f2c0a',
    frozenAt: '2026-06-20T00:00:00Z',
    signed: 1,
    required: 3,
    signedByMe: false,
    ...over,
  })

  it('lists frozen versions, unsigned first, with the sign-off deep link', async () => {
    signIn(['dashboard.view', 'reports.view', 'reports.signoff'])
    home({
      persona: 'board',
      signatures: [
        signature({ versionId: 'v1', versionLabel: 'Candidate 1', signedByMe: true, reportId: 'r0' }),
        signature({}),
      ],
    })
    renderQueue('signatures')
    expect(await screen.findByRole('heading', { level: 1, name: 'Signatures' })).toBeInTheDocument()
    const rows = await screen.findAllByRole('listitem')
    expect(rows).toHaveLength(2)
    expect(within(rows[0]).getByText('Sustainability report 2026 · Candidate 2')).toBeInTheDocument()
    expect(within(rows[0]).getByText(/1 of 3 signed/)).toBeInTheDocument()
    expect(within(rows[0]).getByText('Content fingerprint 9f2c0a')).toBeInTheDocument()
    expect(within(rows[0]).getByRole('link', { name: 'Review and sign' })).toHaveAttribute(
      'href',
      '/reports/r1?panel=signoff',
    )
    expect(within(rows[1]).getByText('You have signed')).toBeInTheDocument()
    expect(within(rows[1]).queryByRole('link')).toBeNull()
  })

  it('is calm when nothing needs a signature', async () => {
    signIn(['dashboard.view', 'reports.view', 'reports.signoff'])
    home({ persona: 'board', signatures: [] })
    renderQueue('signatures')
    expect(await screen.findByText('Nothing needs your signature')).toBeInTheDocument()
  })
})
