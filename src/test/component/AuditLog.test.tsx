/**
 * /admin/audit — events load, empty and filtered-empty states, error + retry,
 * filters reach the API, paging, expanding a row, and CSV export.
 */
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { http, HttpResponse } from 'msw'
import { server } from '../server'
import { TestProviders } from '../providers'
import { setToken } from '../../lib/session'
import AuditLog from '../../features/assurance/AuditLog'

const event = (i: number, over: Record<string, unknown> = {}) => ({
  id: `e${i}`,
  user_id: 'u1',
  user_name: 'Jane Mitchell',
  user_email: 'admin@aeiforo.com',
  action: 'auth.login',
  resource_type: 'user',
  resource_id: 'u1',
  details: { email: 'admin@aeiforo.com' },
  ip_address: '10.0.0.1',
  created_at: '2026-12-21T09:00:00Z',
  ...over,
})

let lastQuery: URLSearchParams | null = null
function mockAudit(handler: (q: URLSearchParams) => Response) {
  server.use(
    http.get('/api/users', () =>
      HttpResponse.json([
        {
          id: 'u1',
          email: 'admin@aeiforo.com',
          name: 'Jane Mitchell',
          avatar_url: null,
          is_active: true,
          created_at: '',
          last_login: null,
          roles: [],
        },
      ]),
    ),
    http.get('/api/org', ({ request }) =>
      new URL(request.url).searchParams.get('view') === 'saved-views' ? HttpResponse.json([]) : undefined,
    ),
    http.get('/api/audit', ({ request }) => {
      lastQuery = new URL(request.url).searchParams
      return handler(lastQuery)
    }),
  )
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/admin/audit']}>
      <TestProviders>
        <AuditLog />
      </TestProviders>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  setToken('fake-jwt')
  lastQuery = null
})

describe('<AuditLog />', () => {
  it('lists events with humanised actions and expands a row to its details', async () => {
    mockAudit(() =>
      HttpResponse.json({
        rows: [
          event(1),
          event(2, { action: 'report.section_saved', resource_type: 'report', details: { section: 'E1' } }),
        ],
        total: 2,
        limit: 50,
        offset: 0,
      }),
    )
    renderPage()
    expect(await screen.findAllByText('Signed in')).toHaveLength(1)
    expect(screen.getByText('Report section saved')).toBeInTheDocument()
    expect(screen.getByText('2 events')).toBeInTheDocument()
    const row = screen.getByText('Report section saved').closest('tr') as HTMLElement
    await userEvent.click(within(row).getByRole('button', { name: 'Show' }))
    expect(await screen.findByText(/"section": "E1"/)).toBeInTheDocument()
  })

  it('sends the action filter to the API and offers to clear a filtered-empty result', async () => {
    mockAudit((q) =>
      q.get('actions')
        ? HttpResponse.json({ rows: [], total: 0, limit: 50, offset: 0 })
        : HttpResponse.json({ rows: [event(1)], total: 1, limit: 50, offset: 0 }),
    )
    renderPage()
    await screen.findByText('Signed in')
    await userEvent.click(screen.getByRole('button', { name: /Action type/ }))
    await userEvent.click(screen.getByRole('checkbox', { name: /User added/ }))
    await waitFor(() => expect(lastQuery?.get('actions')).toBe('user.create'))
    expect(await screen.findByText('No audit events match')).toBeInTheDocument()
    await userEvent.click(screen.getAllByRole('button', { name: /Clear all filters|Clear filters/ })[0])
    expect(await screen.findByText('Signed in')).toBeInTheDocument()
  })

  it('pages through results', async () => {
    mockAudit((q) => {
      const offset = Number(q.get('offset') ?? 0)
      return HttpResponse.json({
        rows: [event(offset + 1, { user_name: offset ? 'Second Page' : 'First Page' })],
        total: 75,
        limit: 50,
        offset,
      })
    })
    renderPage()
    expect(await screen.findByText('First Page')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Next/ }))
    expect(await screen.findByText('Second Page')).toBeInTheDocument()
    expect(lastQuery?.get('offset')).toBe('50')
  })

  it('shows the empty state when nothing was recorded', async () => {
    mockAudit(() => HttpResponse.json({ rows: [], total: 0, limit: 50, offset: 0 }))
    renderPage()
    expect(await screen.findByText('No audit events yet')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Export CSV/ })).toBeDisabled()
  })

  it('shows an error with retry', async () => {
    let calls = 0
    mockAudit(() => {
      calls += 1
      return calls === 1
        ? HttpResponse.json({ error: 'down', code: 'server_error' }, { status: 500 })
        : HttpResponse.json({ rows: [event(1)], total: 1, limit: 50, offset: 0 })
    })
    renderPage()
    expect(await screen.findByText("The audit log didn't load")).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /retry|try again/i }))
    expect(await screen.findByText('Signed in')).toBeInTheDocument()
  })

  it('exports the filtered events as CSV', async () => {
    mockAudit((q) =>
      q.get('format') === 'csv'
        ? new HttpResponse('id,action\n', { headers: { 'Content-Type': 'text/csv' } })
        : HttpResponse.json({ rows: [event(1)], total: 1, limit: 50, offset: 0 }),
    )
    const createUrl = vi.fn(() => 'blob:csv')
    const revoke = vi.fn()
    Object.assign(URL, { createObjectURL: createUrl, revokeObjectURL: revoke })
    renderPage()
    await screen.findByText('Signed in')
    await userEvent.click(screen.getByRole('button', { name: /Export CSV/ }))
    await waitFor(() => expect(createUrl).toHaveBeenCalled())
    expect(lastQuery?.get('format')).toBe('csv')
  })
})
