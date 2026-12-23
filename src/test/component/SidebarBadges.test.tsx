/**
 * The sidebar's counts come from the persona-home payload the shell already
 * holds (GET /api/dashboard/home, scoped to the session by the server). It
 * never asks for the organisation-wide assignment list, which the server
 * refuses to callers without `workflow.view` (a tenant-defined role can lack
 * it), and it never polls on its own.
 */
import { render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { http, HttpResponse } from 'msw'
import { server } from '../server'
import { TestProviders } from '../providers'
import { setToken } from '../../lib/session'
import { FrameworkProvider } from '../../lib/FrameworkProvider'
import { ThemeProvider } from '../../ui/theme'
import Sidebar from '../../app/shell/Sidebar'

function signInAs(user: Record<string, unknown>) {
  setToken('test-token')
  localStorage.setItem('aeiforo_auth_user', JSON.stringify(user))
  server.use(http.get('/api/auth/me', () => HttpResponse.json({ ...user, orgId: user['tenantId'] })))
}

function track(home: Record<string, unknown>) {
  const calls: string[] = []
  server.use(
    http.get('/api/dashboard/home', () => {
      calls.push('home')
      return HttpResponse.json({
        persona: 'reviewer',
        generatedAt: '2026-07-02T08:00:00.000Z',
        locale: 'en',
        period: null,
        deadlines: [],
        unreadNotifications: 0,
        ...home,
      })
    }),
    http.get('/api/org', ({ request }) => {
      const view = new URL(request.url).searchParams.get('view') ?? ''
      calls.push(`org:${view}`)
      if (view === 'enabled-frameworks') return HttpResponse.json([{ framework_id: 'gri' }])
      if (view === 'tenant-brand') return HttpResponse.json({})
      return HttpResponse.json([])
    }),
    http.get('/api/ai/anomaly-scan', () => {
      calls.push('anomaly-scan')
      return HttpResponse.json({ anomalies: [], summary: { critical: 0 } })
    }),
  )
  return calls
}

function renderSidebar() {
  return render(
    <MemoryRouter>
      <TestProviders>
        <ThemeProvider>
          <FrameworkProvider>
            <Sidebar collapsed={false} onToggle={() => {}} />
          </FrameworkProvider>
        </ThemeProvider>
      </TestProviders>
    </MemoryRouter>,
  )
}

const queue = (stage: string, count: number) => ({
  stage,
  count,
  excludedOwn: 0,
  ageBuckets: { under2d: count, d2to7: 0, over7d: 0 },
  items: [],
})

describe('sidebar live badges', () => {
  it('shows a reviewer what waits for review, from the home payload alone', async () => {
    signInAs({
      id: 'u1',
      email: 'tl@example.com',
      name: 'Lead',
      role: 'TL',
      tenantId: 'o1',
      roles: ['subsidiary_lead'],
      primaryRole: 'subsidiary_lead',
      permissions: ['dashboard.view', 'workflow.view', 'workflow.review'],
    })
    const calls = track({ review: queue('review', 5) })
    renderSidebar()
    const nav = await screen.findByRole('navigation')
    await waitFor(() => expect(within(nav).getByRole('link', { name: /Review/ })).toHaveTextContent('Review5'))
    expect(calls).toContain('home')
    expect(calls).not.toContain('org:assignments')
    expect(calls).not.toContain('org:my-assignments')
    expect(calls).not.toContain('anomaly-scan')
  })

  it('counts signatures for a tenant role without workflow.view, and asks for nothing the server would refuse', async () => {
    // A tenant's custom read-only role (system roles all hold workflow.view).
    signInAs({
      id: 'u2',
      email: 'reader@example.com',
      name: 'Reader',
      role: 'SO',
      tenantId: 'o1',
      roles: ['esg_reader'],
      primaryRole: null,
      permissions: [
        'dashboard.view',
        'reports.view',
        'reports.signoff',
        'analytics.view',
        'aggregator.view',
        'audit.view',
      ],
    })
    const sig = (signedByMe: boolean, versionId: string) => ({
      reportId: 'r1',
      reportTitle: 'Report',
      versionId,
      versionLabel: 'v1',
      contentHash: 'abc',
      frozenAt: '2026-06-01T00:00:00Z',
      signed: 1,
      required: 3,
      signedByMe,
    })
    const calls = track({ persona: 'board', signatures: [sig(false, 'v1'), sig(true, 'v0')] })
    renderSidebar()
    const nav = await screen.findByRole('navigation')
    await waitFor(() => expect(within(nav).getByRole('link', { name: /Review/ })).toHaveTextContent('Review1'))
    expect(within(nav).getByRole('link', { name: /Review/ })).toHaveAttribute('href', '/workflow/signatures')
    expect(calls).not.toContain('org:assignments')
  })

  it('shows no badge while nothing waits', async () => {
    signInAs({
      id: 'u3',
      email: 'maya@example.com',
      name: 'Maya',
      role: 'FM',
      tenantId: 'o1',
      roles: ['data_contributor'],
      primaryRole: 'data_contributor',
      permissions: ['dashboard.view', 'mytasks.view', 'data.view', 'data.enter', 'data.upload', 'reports.view'],
    })
    track({
      persona: 'contributor',
      mine: {
        counts: { open: 0, returned: 0, overdue: 0, dueThisWeek: 0, awaitingReview: 2, approved: 4, total: 6 },
        items: [],
      },
    })
    renderSidebar()
    const nav = await screen.findByRole('navigation')
    await waitFor(() =>
      expect(
        within(nav)
          .getAllByRole('link')
          .map((a) => a.textContent),
      ).toEqual(['Home', 'Collect', 'Report', 'Future ReportingBeta']),
    )
  })
})
