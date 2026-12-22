/**
 * /calculators — loading, error + retry, the empty catalog, and the main flow
 * (a line-item calculator lists its questionnaire items; search filters them
 * and offers to clear).
 */
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { http, HttpResponse, delay } from 'msw'
import { server } from '../server'
import { TestProviders } from '../providers'
import { setToken } from '../../lib/session'
import Calculators from '../../features/calculators/Calculators'

const item = (over: Record<string, unknown> = {}) => ({
  id: 'q-305-1',
  section: 'Emissions',
  subsection: 'GRI 305',
  gri_code: '305-1 (2016)',
  line_item: 'Total direct (Scope 1) GHG emissions',
  unit: 'tCO2e',
  scope_split: 'scope_1',
  default_workflow_role: 'FM',
  entry_mode_default: 'Calculator',
  target_fy2026: null,
  footnote_refs: [],
  reporting_scope: 'group',
  ...over,
})

function mockTree(handler: () => Response | Promise<Response>) {
  server.use(
    http.get('/api/workflow', ({ request }) => {
      if (new URL(request.url).searchParams.get('view') === 'tree') return handler()
      return HttpResponse.json([])
    }),
    http.get('/api/emission-factors', () => HttpResponse.json([])),
    http.get('/api/org-settings', () => HttpResponse.json({ settings: { market: 'global' } })),
    http.get('/api/pcaf/portfolio-summary', () =>
      HttpResponse.json({ asset_count: 0, total_financed_emissions: 0, by_asset_class: [] }),
    ),
  )
}

function renderPage() {
  return render(
    <MemoryRouter>
      <TestProviders>
        <Calculators />
      </TestProviders>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  setToken('test-token')
  localStorage.setItem(
    'aeiforo_auth_user',
    JSON.stringify({
      id: 'u1',
      email: 'admin@example.com',
      name: 'Admin',
      role: 'PA',
      tenantId: 'o1',
      roles: ['platform_admin'],
      permissions: ['calculators.edit', 'data.upload'],
    }),
  )
})

describe('Calculators hub', () => {
  it('leads with the Scope 3 and PCAF calculators while the catalog loads', async () => {
    mockTree(async () => {
      await delay(50)
      return HttpResponse.json([item()])
    })
    renderPage()
    expect(screen.getByRole('heading', { level: 1, name: 'Calculators' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Scope 3 calculators/ })).toHaveAttribute('href', '/calculators/scope3')
    expect(screen.getByRole('link', { name: /PCAF financed emissions/ })).toHaveAttribute('href', '/calculators/pcaf')
    expect(await screen.findByText('Total direct (Scope 1) GHG emissions')).toBeInTheDocument()
  })

  it('says so when no line item has a formula', async () => {
    mockTree(() => HttpResponse.json([item({ gri_code: '2-7', line_item: 'Employees', entry_mode_default: 'Manual' })]))
    renderPage()
    expect(await screen.findByText('No calculators apply yet')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open disclosure library' })).toHaveAttribute('href', '/reports/library')
  })

  it('shows an error with a retry that recovers', async () => {
    let fail = true
    mockTree(() => (fail ? HttpResponse.json({ error: 'boom' }, { status: 500 }) : HttpResponse.json([item()])))
    renderPage()
    expect(await screen.findByText('Unable to load calculators', {}, { timeout: 4000 })).toBeInTheDocument()
    fail = false
    await userEvent.click(screen.getByRole('button', { name: /try again/i }))
    expect(await screen.findByText('Total direct (Scope 1) GHG emissions')).toBeInTheDocument()
  })

  it('filters line items by search and clears the filter', async () => {
    mockTree(() => HttpResponse.json([item()]))
    renderPage()
    const search = await screen.findByRole('searchbox', { name: /Search calculators/ })
    await userEvent.type(search, 'water')
    expect(await screen.findByText(/No calculators matching/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /clear/i }))
    await waitFor(() => expect(screen.getByText('Total direct (Scope 1) GHG emissions')).toBeInTheDocument())
  })
})
