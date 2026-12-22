/**
 * /admin/periods (src/features/workflow/ReportingPeriods): load, empty,
 * error, a lifecycle transition and the ?new=1 create sheet against a mocked
 * /api/org.
 */
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { server } from '../server'
import { TestProviders } from '../providers'
import ReportingPeriods from '../../features/workflow/ReportingPeriods'
import { FrameworkContext, getFramework } from '../../lib/frameworks'
import type { ReportingPeriod } from '../../lib/api/org'

const GRI = getFramework('gri')!

function period(over: Partial<ReportingPeriod>): ReportingPeriod {
  return {
    id: 'p1',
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
    ...over,
  }
}

/** GET /api/org?view=periods answers `periods`; other views fall through to the shared handlers. */
function mockPeriods(periods: ReportingPeriod[] | 'error', posts: unknown[] = []) {
  server.use(
    http.get('/api/org', ({ request }) => {
      if (new URL(request.url).searchParams.get('view') !== 'periods') return undefined
      return periods === 'error'
        ? HttpResponse.json({ error: 'boom', code: 'server_error' }, { status: 500 })
        : HttpResponse.json(periods)
    }),
    http.post('/api/org', async ({ request }) => {
      posts.push(await request.json())
      return HttpResponse.json({ ok: true, id: 'new-id' })
    }),
  )
  return posts
}

function renderPage(path = '/admin/periods') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <TestProviders>
        <FrameworkContext.Provider value={{ active: GRI, setActive: () => {}, enabled: ['gri'], setEnabled: () => {} }}>
          <ReportingPeriods />
        </FrameworkContext.Provider>
      </TestProviders>
    </MemoryRouter>,
  )
}

describe('ReportingPeriods', () => {
  it('leads with the active cycle and lists the others for the framework', async () => {
    mockPeriods([
      period({ id: 'a', label: 'FY 2026', status: 'active' }),
      period({ id: 'b', label: 'FY 2025', year: 2025, status: 'published', published_at: '2026-04-21T08:00:00Z' }),
      period({ id: 'c', label: 'CSRD 2026', framework_id: 'csrd-e1' }),
    ])
    renderPage()
    const lead = await screen.findByRole('region', { name: 'FY 2026' })
    expect(within(lead).getByText('Days to submission deadline')).toBeInTheDocument()
    expect(within(lead).getByRole('button', { name: /Lock/ })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Other cycles' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'FY 2025' })).toBeInTheDocument()
    // Another framework's period is not shown.
    expect(screen.queryByText('CSRD 2026')).not.toBeInTheDocument()
  })

  it('shows the empty state with a create action', async () => {
    mockPeriods([])
    renderPage()
    expect(await screen.findByText('No reporting periods')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Create reporting period' }))
    expect(await screen.findByRole('dialog', { name: 'New reporting period' })).toBeInTheDocument()
  })

  it('shows an error with retry when periods fail to load', async () => {
    mockPeriods('error')
    renderPage()
    expect(await screen.findByText(/Reporting cycles didn.t load/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /try again|retry/i })).toBeInTheDocument()
  })

  it('starts a period in setup', async () => {
    const posts = mockPeriods([period({ id: 's1', label: 'FY 2027', year: 2027, status: 'setup' })])
    renderPage()
    await userEvent.click(await screen.findByRole('button', { name: 'Start period' }))
    await waitFor(() => expect(posts).toContainEqual({ action: 'transition-period', id: 's1', status: 'active' }))
  })

  it('opens the create sheet from ?new=1 and creates a period', async () => {
    const posts = mockPeriods([period({})])
    renderPage('/admin/periods?new=1')
    const sheet = await screen.findByRole('dialog', { name: 'New reporting period' })
    const label = within(sheet).getByLabelText(/Label/)
    await userEvent.clear(label)
    await userEvent.type(label, 'FY 2030')
    await userEvent.click(screen.getByRole('button', { name: 'Create period' }))
    await waitFor(() =>
      expect(posts).toContainEqual(
        expect.objectContaining({ action: 'create-period', framework_id: 'gri', label: 'FY 2030' }),
      ),
    )
  })
})
