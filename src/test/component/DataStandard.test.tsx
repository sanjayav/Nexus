/**
 * /admin/data-standard — loading, error + retry, empty framework, the gap
 * filters (from the summary and the toolbar) and a disclosure's sheet.
 */
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { http, HttpResponse, delay } from 'msw'
import { server } from '../server'
import { TestProviders } from '../providers'
import { setToken } from '../../lib/session'
import { FrameworkProvider } from '../../lib/FrameworkProvider'
import DataStandard from '../../features/reference-data/DataStandard'
import {
  filterStandard,
  groupBySection,
  standardStats,
  DEFAULT_STANDARD_FILTERS,
} from '../../features/reference-data/standard/model'

const row = (over: Record<string, unknown> = {}) => ({
  gri_code: '305-1',
  line_item: 'Direct (Scope 1) GHG emissions',
  line_item_zh: null,
  section: 'Emissions',
  subsection: 'GRI 305',
  unit: 'tCO2e',
  framework_id: 'gri',
  definition: 'Gross direct emissions from owned or controlled sources.',
  calc_method: 'Activity data × emission factor, summed over sources.',
  cadence: 'annual',
  data_owner_role: 'plant_manager',
  reviewer_role: 'subsidiary_lead',
  approver_role: 'group_sustainability_officer',
  cells: 4,
  ...over,
})

const ROWS = [
  row(),
  row({
    gri_code: '305-2',
    line_item: 'Energy indirect (Scope 2) GHG emissions',
    definition: null,
    cadence: 'monthly',
  }),
  row({
    gri_code: '303-3',
    line_item: 'Water withdrawal',
    section: 'Water',
    unit: 'ML',
    calc_method: null,
    approver_role: null,
    cadence: 'quarterly',
  }),
]

function mockStandard(handler: () => Response | Promise<Response>) {
  server.use(
    http.get('/api/org', ({ request }) => {
      const view = new URL(request.url).searchParams.get('view')
      if (view === 'disclosure-standard') return handler()
      if (view === 'enabled-frameworks') return HttpResponse.json(['gri'])
      return HttpResponse.json([])
    }),
  )
}

function renderPage() {
  return render(
    <MemoryRouter>
      <TestProviders>
        <FrameworkProvider>
          <DataStandard />
        </FrameworkProvider>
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
      permissions: ['admin.org'],
    }),
  )
})

describe('data standard model', () => {
  it('filters by gap and cadence, groups by section and counts coverage', () => {
    const rows = ROWS as never[]
    expect(filterStandard(rows, { ...DEFAULT_STANDARD_FILTERS, gap: 'definition' }, false)).toHaveLength(1)
    expect(filterStandard(rows, { ...DEFAULT_STANDARD_FILTERS, gap: 'owner' }, false)).toHaveLength(1)
    expect(filterStandard(rows, { ...DEFAULT_STANDARD_FILTERS, cadence: 'monthly' }, false)).toHaveLength(1)
    expect(groupBySection(rows, false).map((g) => [g.section, g.rows.length])).toEqual([
      ['Emissions', 2],
      ['Water', 1],
    ])
    expect(standardStats(rows)).toEqual({ total: 3, withDefinition: 2, withMethod: 2, withChain: 2 })
  })
})

describe('<DataStandard />', () => {
  it('loads the catalogue grouped by section', async () => {
    mockStandard(async () => {
      await delay(50)
      return HttpResponse.json(ROWS)
    })
    renderPage()
    expect(screen.getByRole('heading', { level: 1, name: 'ESG data standard' })).toBeInTheDocument()
    const table = await screen.findByRole('table', { name: 'Disclosure standard' })
    expect(within(table).getByText('Emissions')).toBeInTheDocument()
    expect(within(table).getByText('Water withdrawal')).toBeInTheDocument()
  })

  it('explains an empty framework', async () => {
    mockStandard(() => HttpResponse.json([]))
    renderPage()
    expect(await screen.findByText(/No data standard for/)).toBeInTheDocument()
  })

  it('shows an error with a retry that recovers', async () => {
    let fail = true
    mockStandard(() => (fail ? HttpResponse.json({ error: 'boom' }, { status: 500 }) : HttpResponse.json(ROWS)))
    renderPage()
    expect(await screen.findByText("The data standard didn't load", {}, { timeout: 5000 })).toBeInTheDocument()
    fail = false
    await userEvent.click(screen.getByRole('button', { name: /try again/i }))
    expect(await screen.findByRole('table', { name: 'Disclosure standard' })).toBeInTheDocument()
  })

  it('narrows to the missing definitions from the summary, then opens one', async () => {
    mockStandard(() => HttpResponse.json(ROWS))
    const user = userEvent.setup()
    renderPage()
    await screen.findByRole('table', { name: 'Disclosure standard' })
    await user.click(screen.getAllByText('1 missing — show it')[0])
    const table = screen.getByRole('table', { name: 'Disclosure standard' })
    await waitFor(() => expect(within(table).queryByText('Water withdrawal')).not.toBeInTheDocument())
    expect(screen.getByRole('combobox', { name: 'Show' })).toHaveValue('definition')
    await user.click(within(table).getByRole('button', { name: /Energy indirect/ }))
    const sheet = await screen.findByRole('dialog')
    expect(within(sheet).getByText(/No canonical definition yet/)).toBeInTheDocument()
    expect(within(sheet).getByText('Ownership chain')).toBeInTheDocument()
    expect(within(sheet).getByText('Group sustainability officer')).toBeInTheDocument()
  })
})
