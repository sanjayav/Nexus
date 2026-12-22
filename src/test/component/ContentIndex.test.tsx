import '../../i18n'
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { http, HttpResponse } from 'msw'
import { server } from '../server'
import { TestProviders } from '../providers'
import ContentIndex from '../../features/disclosure/ContentIndex'
import { FrameworkContext, getFramework, type Framework } from '../../lib/frameworks'
import { setToken } from '../../lib/session'
import type { ContentIndexRow } from '../../features/disclosure/api'

const GRI = getFramework('gri') as Framework

const ROWS: ContentIndexRow[] = [
  {
    id: '305-1|Direct (Scope 1) GHG emissions',
    gri_code: '305-1',
    line_item: 'Direct (Scope 1) GHG emissions',
    section: 'Emissions',
    subsection: 'GRI 305',
    unit: 'tCO2e',
    reporting_scope: 'group',
    total: 2,
    approved: 2,
    in_review: 0,
    status: 'fully',
    response_type: null,
  },
  {
    id: '305-2|Energy indirect (Scope 2) GHG emissions',
    gri_code: '305-2',
    line_item: 'Energy indirect (Scope 2) GHG emissions',
    section: 'Emissions',
    subsection: 'GRI 305',
    unit: 'tCO2e',
    reporting_scope: 'group',
    total: 3,
    approved: 1,
    in_review: 1,
    status: 'partially',
    response_type: null,
  },
  {
    id: '303-3|Water withdrawal',
    gri_code: '303-3',
    line_item: 'Water withdrawal',
    section: 'Water',
    subsection: 'GRI 303',
    unit: 'ML',
    reporting_scope: 'group',
    total: 0,
    approved: 0,
    in_review: 0,
    status: 'omitted',
    response_type: null,
  },
  {
    id: '2-1|Organizational details',
    gri_code: '2-1',
    line_item: 'Organizational details',
    section: 'General',
    subsection: 'GRI 2',
    unit: null,
    reporting_scope: 'group',
    total: 0,
    approved: 0,
    in_review: 0,
    status: 'omitted',
    response_type: null,
  },
]

function mockIndex(rows: ContentIndexRow[] | 'error') {
  server.use(
    http.get('/api/org', ({ request }) => {
      const view = new URL(request.url).searchParams.get('view')
      if (view === 'content-index')
        return rows === 'error'
          ? HttpResponse.json({ error: 'boom', code: 'server_error' }, { status: 500 })
          : HttpResponse.json(rows)
      if (view === 'material-topics') {
        return HttpResponse.json([
          {
            id: 't1',
            framework_id: 'gri',
            topic_name: 'Climate change',
            topic_category: null,
            linked_gri_codes: ['305-1'],
            impact_score: 4,
            financial_score: 4,
            dma_status: 'material',
            rationale: null,
            owner_email: null,
            assessed_at: null,
            created_at: '2026-01-01',
          },
        ])
      }
      return HttpResponse.json([])
    }),
  )
}

function Where() {
  const loc = useLocation()
  return <div data-testid="where">{loc.pathname + loc.search}</div>
}

function renderIndex() {
  return render(
    <MemoryRouter initialEntries={['/reports/library']}>
      <TestProviders>
        <FrameworkContext.Provider value={{ active: GRI, setActive: () => {}, enabled: ['gri'], setEnabled: () => {} }}>
          <Routes>
            <Route path="/reports/library" element={<ContentIndex />} />
            <Route path="/disclosure-editor/:frameworkId" element={<Where />} />
          </Routes>
        </FrameworkContext.Provider>
      </TestProviders>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  setToken('fake-jwt')
  localStorage.setItem(
    'aeiforo_auth_user',
    JSON.stringify({
      id: 'u1',
      email: 'admin@aeiforo.com',
      name: 'Test Admin',
      role: 'PA',
      tenantId: 'o1',
      roles: ['platform_admin'],
      permissions: ['reports.view'],
    }),
  )
})

describe('<ContentIndex />', () => {
  it('shows coverage and one row per disclosure with its approval progress', async () => {
    mockIndex(ROWS)
    renderIndex()
    expect(await screen.findByText('Direct (Scope 1) GHG emissions')).toBeInTheDocument()
    // Lead sentence: 1 of 4 fully reported.
    expect(screen.getByText(/1 of 4 disclosures in GRI Standards are fully reported/)).toBeInTheDocument()
    expect(screen.getByText('2/2')).toBeInTheDocument()
    expect(screen.getByText('1/3')).toBeInTheDocument()
    expect(screen.getAllByText('Not assigned')).toHaveLength(2)
    // The material topic column resolves by code.
    expect(screen.getByText('Climate change')).toBeInTheDocument()
  })

  it('filters by status and search, and clears filters', async () => {
    mockIndex(ROWS)
    renderIndex()
    await screen.findByText('Water withdrawal')
    fireEvent.click(screen.getByRole('radio', { name: /Omitted 2/ }))
    expect(screen.queryByText('Direct (Scope 1) GHG emissions')).not.toBeInTheDocument()
    expect(screen.getByText('Water withdrawal')).toBeInTheDocument()
    expect(screen.getByText('Showing 2 of 4')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Search disclosures'), { target: { value: 'nothing matches this' } })
    expect(screen.queryByText('Water withdrawal')).not.toBeInTheDocument()
    fireEvent.click(screen.getAllByRole('button', { name: /Clear filters/ })[0])
    expect(await screen.findByText('Direct (Scope 1) GHG emissions')).toBeInTheDocument()
    expect(screen.getByText('4 disclosures')).toBeInTheDocument()
  })

  it('filters to material topics only', async () => {
    mockIndex(ROWS)
    renderIndex()
    await screen.findByText('Water withdrawal')
    fireEvent.click(screen.getByRole('button', { name: 'Material topics only' }))
    expect(screen.queryByText('Water withdrawal')).not.toBeInTheDocument()
    expect(screen.getByText('Direct (Scope 1) GHG emissions')).toBeInTheDocument()
  })

  it('opens a disclosure in the editor at that code', async () => {
    mockIndex(ROWS)
    renderIndex()
    const row = (await screen.findByText('Energy indirect (Scope 2) GHG emissions')).closest('tr') as HTMLElement
    fireEvent.click(within(row).getByRole('link', { name: 'Open 305-2 in the editor' }))
    await waitFor(() =>
      expect(screen.getByTestId('where').textContent).toBe(
        `/disclosure-editor/gri?code=305-2&line=${encodeURIComponent('Energy indirect (Scope 2) GHG emissions')}`,
      ),
    )
  })

  it('renders the empty state when nothing is assigned yet', async () => {
    mockIndex([])
    renderIndex()
    expect(await screen.findByText('The GRI content index is empty')).toBeInTheDocument()
    expect(screen.getByText('Go to assignments')).toBeInTheDocument()
  })

  it('renders the error state with a retry', async () => {
    mockIndex('error')
    renderIndex()
    expect(await screen.findByText("The disclosures library didn't load")).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /retry|try again/i })).toBeInTheDocument()
  })
})
