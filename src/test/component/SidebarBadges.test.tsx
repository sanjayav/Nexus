/**
 * The sidebar's live badges read the org-wide assignment list (review and
 * approval queue counts) only for callers holding `workflow.view`. A custom
 * role can lack it, and the server answers that list with 403.
 */
import { render, screen, waitFor } from '@testing-library/react'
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

function trackOrgViews() {
  const views: string[] = []
  server.use(
    http.get('/api/org', ({ request }) => {
      const view = new URL(request.url).searchParams.get('view') ?? ''
      views.push(view)
      if (view === 'enabled-frameworks') return HttpResponse.json([{ framework_id: 'gri' }])
      if (view === 'tenant-brand') return HttpResponse.json({})
      return HttpResponse.json([])
    }),
  )
  return views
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

describe('sidebar live badges', () => {
  it('reads the org-wide assignment list for a reviewer', async () => {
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
    const views = trackOrgViews()
    renderSidebar()
    await screen.findByRole('navigation')
    await waitFor(() => expect(views).toContain('assignments'))
  })

  it('never asks a caller without workflow.view for the list the server would refuse', async () => {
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
    const views = trackOrgViews()
    renderSidebar()
    await screen.findByRole('navigation')
    await waitFor(() => expect(views).toContain('my-assignments'))
    expect(views).not.toContain('assignments')
  })
})
