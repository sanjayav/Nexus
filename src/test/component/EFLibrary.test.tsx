/**
 * /data/ef-library — loading, empty library, error + retry, filtering
 * (search, versions), the factor sheet with provenance and versions, and
 * the add-factor validation and POST.
 */
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { http, HttpResponse, delay } from 'msw'
import { server } from '../server'
import { TestProviders } from '../providers'
import { setToken } from '../../lib/session'
import EFLibrary from '../../features/reference-data/EFLibrary'
import {
  applyFilters,
  DEFAULT_FILTERS,
  preferredByPublisher,
  toFactorRow,
  versionsOf,
} from '../../features/reference-data/ef/model'
import { validateFactor, blankForm } from '../../features/reference-data/ef/factorForm'
import i18n from '../../i18n'

const factor = (over: Record<string, unknown> = {}) => ({
  id: 'ef-diesel-ipcc',
  scope: 1,
  category: 'stationary_combustion',
  subcategory: 'liquid_fuel',
  fuel_or_activity: 'Diesel',
  region: 'GLOBAL',
  unit: 'kgCO2e/litre',
  co2e_per_unit: '2.68',
  co2_per_unit: '2.65',
  ch4_per_unit: null,
  n2o_per_unit: null,
  source: 'IPCC 2006 Guidelines',
  source_version: '2006',
  valid_from: '2024-01-01',
  valid_to: null,
  notes: null,
  is_active: true,
  created_at: '2026-01-05T00:00:00Z',
  preferred: true,
  ...over,
})

const LIBRARY = [
  factor(),
  factor({
    id: 'ef-diesel-defra',
    source: 'DEFRA 2023',
    source_version: '2023',
    co2e_per_unit: '2.51',
    valid_from: '2023-01-01',
    preferred: false,
  }),
  factor({
    id: 'ef-grid-gb',
    scope: 2,
    category: 'electricity',
    subcategory: null,
    fuel_or_activity: 'Grid electricity',
    region: 'GB',
    unit: 'kgCO2e/kWh',
    co2e_per_unit: '0.207',
    source: 'DEFRA 2024',
    source_version: '2024',
  }),
  factor({
    id: 'ef-old',
    fuel_or_activity: 'Town gas',
    co2e_per_unit: '1.9',
    valid_to: '2020-12-31',
    preferred: false,
  }),
]

function mockLibrary(handler: () => Response | Promise<Response>) {
  server.use(
    http.get('/api/emission-factors', handler),
    http.get('/api/org-settings', () => HttpResponse.json({ settings: { market: 'global' } })),
  )
}

function renderPage() {
  return render(
    <MemoryRouter>
      <TestProviders>
        <EFLibrary />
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
      permissions: ['admin.org', 'data.upload'],
    }),
  )
})

describe('EF library model', () => {
  const rows = LIBRARY.map((r) => toFactorRow(r, Date.parse('2026-06-01')))
  const t = i18n.t.bind(i18n)

  it('marks rows past valid_to as deprecated and reads the data year', () => {
    expect(rows.find((r) => r.id === 'ef-old')?.deprecated).toBe(true)
    expect(rows[0].year).toBe('2006')
  })

  it('filters by versions view and search', () => {
    expect(applyFilters(rows, DEFAULT_FILTERS, t).map((r) => r.id)).toEqual(['ef-diesel-ipcc', 'ef-grid-gb'])
    expect(applyFilters(rows, { ...DEFAULT_FILTERS, versions: 'current' }, t)).toHaveLength(3)
    expect(applyFilters(rows, { ...DEFAULT_FILTERS, versions: 'all', search: 'town' }, t).map((r) => r.id)).toEqual([
      'ef-old',
    ])
  })

  it('groups versions of one activity, preferred first, and counts publishers', () => {
    expect(versionsOf(rows[1], rows).map((r) => r.id)).toEqual(['ef-diesel-ipcc', 'ef-diesel-defra'])
    expect(preferredByPublisher(rows)).toEqual([
      { id: 'ipcc', count: 1 },
      { id: 'defra', count: 1 },
    ])
  })

  it('validates a draft factor', () => {
    const msg = { required: 'req', positive: 'pos' }
    const blank = blankForm('GLOBAL', 'DEFRA', new Date('2026-12-22'))
    expect(blank.source_version).toBe('2025')
    expect(Object.keys(validateFactor(blank, msg)).sort()).toEqual([
      'category',
      'co2e_per_unit',
      'fuel_or_activity',
      'unit',
    ])
    expect(
      validateFactor({ ...blank, fuel_or_activity: 'x', category: 'y', unit: 'kg', co2e_per_unit: '-1' }, msg),
    ).toEqual({ co2e_per_unit: 'pos' })
  })
})

describe('<EFLibrary />', () => {
  it('shows a skeleton, then the preferred factors with the library summary', async () => {
    mockLibrary(async () => {
      await delay(50)
      return HttpResponse.json(LIBRARY)
    })
    renderPage()
    expect(screen.getByRole('heading', { level: 1, name: 'Emission factors' })).toBeInTheDocument()
    const table = await screen.findByRole('table', { name: 'Emission factor list' })
    expect(within(table).getByText('Diesel')).toBeInTheDocument()
    expect(within(table).getByText('Grid electricity')).toBeInTheDocument()
    expect(within(table).queryByText('Town gas')).not.toBeInTheDocument()
    expect(screen.getByText('2 factors')).toBeInTheDocument()
  })

  it('offers setup when the library is empty', async () => {
    mockLibrary(() => HttpResponse.json([]))
    renderPage()
    expect(await screen.findByText('The library is empty')).toBeInTheDocument()
  })

  it('shows an error with a retry that recovers', async () => {
    let fail = true
    mockLibrary(() => (fail ? HttpResponse.json({ error: 'boom' }, { status: 500 }) : HttpResponse.json(LIBRARY)))
    renderPage()
    expect(await screen.findByText("Couldn't load emission factors", {}, { timeout: 5000 })).toBeInTheDocument()
    fail = false
    await userEvent.click(screen.getByRole('button', { name: /try again/i }))
    expect(await screen.findByRole('table', { name: 'Emission factor list' })).toBeInTheDocument()
  })

  it('searches, widens to deprecated versions, and clears filters from the empty state', async () => {
    mockLibrary(() => HttpResponse.json(LIBRARY))
    const user = userEvent.setup()
    renderPage()
    const search = await screen.findByRole('searchbox', { name: /Search factor/ })
    await user.type(search, 'town')
    expect(await screen.findByText('No factors match')).toBeInTheDocument()
    await user.selectOptions(screen.getByRole('combobox', { name: 'Versions shown' }), 'all')
    expect(await screen.findByText('Town gas')).toBeInTheDocument()
    await user.clear(search)
    await user.type(search, 'zzz')
    await user.click(await screen.findByRole('button', { name: /clear filters/i }))
    await waitFor(() => expect(screen.getByText('Grid electricity')).toBeInTheDocument())
  })

  it('opens a factor with its provenance and other versions', async () => {
    mockLibrary(() => HttpResponse.json(LIBRARY))
    const user = userEvent.setup()
    renderPage()
    const table = await screen.findByRole('table', { name: 'Emission factor list' })
    await user.click(within(table).getByRole('button', { name: /Diesel/ }))
    const sheet = await screen.findByRole('dialog')
    expect(within(sheet).getByText('Provenance')).toBeInTheDocument()
    expect(within(sheet).getByText('IPCC 2006 Guidelines')).toBeInTheDocument()
    expect(within(sheet).getByText('2 versions of this factor')).toBeInTheDocument()
  })

  it('validates and saves a new factor', async () => {
    let posted: Record<string, unknown> | null = null
    mockLibrary(() => HttpResponse.json(LIBRARY))
    server.use(
      http.post('/api/emission-factors', async ({ request }) => {
        posted = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ id: 'new' }, { status: 201 })
      }),
    )
    const user = userEvent.setup()
    renderPage()
    await screen.findByRole('table', { name: 'Emission factor list' })
    await user.click(screen.getByRole('button', { name: 'Add factor' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Add factor' }))
    expect(await within(dialog).findByText('Check the highlighted fields.')).toBeInTheDocument()
    await user.type(within(dialog).getByLabelText(/Factor name/), 'Biodiesel B20')
    await user.type(within(dialog).getByLabelText(/Category/), 'liquid fuel')
    await user.type(within(dialog).getByLabelText(/^Value/), '2.1')
    await user.type(within(dialog).getByLabelText(/^Unit/), 'kgCO2e/litre')
    await user.click(within(dialog).getByRole('button', { name: 'Add factor' }))
    await waitFor(() =>
      expect(posted).toMatchObject({
        fuel_or_activity: 'Biodiesel B20',
        category: 'liquid_fuel',
        co2e_per_unit: 2.1,
        scope: 1,
        source: 'DEFRA',
        region: 'GLOBAL',
      }),
    )
  })
})
