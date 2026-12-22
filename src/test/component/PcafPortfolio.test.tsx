/**
 * /calculators/pcaf — locked without `calculators.edit`, loading → portfolio,
 * empty year, error + retry, deleting a holding after confirming, and adding
 * one through the asset-class picker.
 */
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { http, HttpResponse, delay } from 'msw'
import { server } from '../server'
import { TestProviders } from '../providers'
import { setToken } from '../../lib/session'
import { ConfirmHost } from '../../ui/ConfirmSheet'
import PcafPortfolio from '../../features/calculators/PcafPortfolio'

const ASSET = {
  id: 'a1',
  org_id: 'o1',
  reporting_year: 2026,
  asset_class: 'listed_equity',
  counterparty_name: 'Northwind Steel plc',
  counterparty_sector: 'steel',
  counterparty_country: 'GB',
  outstanding_amount: '42000000',
  reporting_currency: 'USD',
  total_value: '1800000000',
  total_value_basis: 'EVIC',
  attribution_factor: '0.023333',
  reported_emissions_scope1: null,
  reported_emissions_scope2: null,
  reported_emissions_scope3: null,
  estimated_emissions: null,
  emissions_basis: 'reported',
  financed_emissions_scope1: '21400',
  financed_emissions_scope2: '3100',
  financed_emissions_scope3: '0',
  financed_emissions_total: '24500',
  data_quality_score: 2,
  data_quality_rationale: null,
  notes: null,
  created_by: null,
  created_at: '',
  updated_at: '',
}

const summary = (assets: (typeof ASSET)[]) => ({
  reporting_year: 2026,
  total_financed_emissions: assets.length ? 24500 : 0,
  total_financed_scope1: 21400,
  total_financed_scope2: 3100,
  total_financed_scope3: 0,
  total_outstanding: assets.length ? 42000000 : 0,
  asset_count: assets.length,
  weighted_data_quality: 2,
  coverage_reported_pct: 100,
  coverage_estimated_pct: 0,
  by_asset_class: assets.length
    ? [
        {
          asset_class: 'listed_equity',
          asset_count: 1,
          outstanding_total: 42000000,
          financed_total: 24500,
          financed_scope1: 21400,
          financed_scope2: 3100,
          financed_scope3: 0,
          weighted_dq: 2,
        },
      ]
    : [],
  top_emitters: [],
})

function mockPortfolio(state: { assets: (typeof ASSET)[]; fail?: boolean; slow?: boolean }) {
  server.use(
    http.get('/api/pcaf/assets', async () => {
      if (state.slow) await delay(60)
      return state.fail ? HttpResponse.json({ error: 'boom' }, { status: 500 }) : HttpResponse.json(state.assets)
    }),
    http.get('/api/pcaf/portfolio-summary', () =>
      state.fail ? HttpResponse.json({ error: 'boom' }, { status: 500 }) : HttpResponse.json(summary(state.assets)),
    ),
    http.delete('/api/pcaf/assets', ({ request }) => {
      const id = new URL(request.url).searchParams.get('id')
      state.assets = state.assets.filter((a) => a.id !== id)
      return HttpResponse.json({ ok: true, id })
    }),
    http.get('/api/facilities', () => HttpResponse.json([{ id: 'f1', name: 'Plant A', code: null, is_active: true }])),
  )
}

function signIn(permissions: string[]) {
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
      permissions,
    }),
  )
}

function renderPage() {
  return render(
    <MemoryRouter>
      <TestProviders>
        <PcafPortfolio />
        <ConfirmHost />
      </TestProviders>
    </MemoryRouter>,
  )
}

describe('PCAF portfolio', () => {
  it('is locked without calculator edit rights', () => {
    signIn(['dashboard.view'])
    renderPage()
    expect(screen.getByText("You don't have access to PCAF assets")).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Add asset/ })).not.toBeInTheDocument()
  })

  it('loads the portfolio: financed emissions first, then the holdings', async () => {
    signIn(['calculators.edit'])
    mockPortfolio({ assets: [ASSET], slow: true })
    renderPage()
    expect(await screen.findByText('Total financed emissions')).toBeInTheDocument()
    expect(screen.getByText('Financed emissions by asset class')).toBeInTheDocument()
    const table = screen.getByRole('heading', { name: 'Portfolio' }).closest('section') as HTMLElement
    expect(within(table).getByText('Northwind Steel plc')).toBeInTheDocument()
  })

  it('shows the empty year with an add action', async () => {
    signIn(['calculators.edit'])
    mockPortfolio({ assets: [] })
    renderPage()
    expect(await screen.findByText(/No PCAF assets for FY/)).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Add asset' }).length).toBeGreaterThan(0)
  })

  it('shows an error and recovers on retry', async () => {
    signIn(['calculators.edit'])
    const state = { assets: [ASSET], fail: true }
    mockPortfolio(state)
    renderPage()
    expect(await screen.findByText('Failed to load portfolio', {}, { timeout: 4000 })).toBeInTheDocument()
    state.fail = false
    await userEvent.click(screen.getByRole('button', { name: /try again/i }))
    expect(await screen.findByText('Total financed emissions')).toBeInTheDocument()
  })

  it('deletes a holding after confirming', async () => {
    signIn(['calculators.edit'])
    mockPortfolio({ assets: [ASSET] })
    renderPage()
    await userEvent.click(await screen.findByRole('button', { name: 'Delete Northwind Steel plc' }))
    const dialog = await screen.findByRole('alertdialog')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Delete' }))
    expect(await screen.findByText(/No PCAF assets for FY/)).toBeInTheDocument()
  })

  it('adds an asset through the asset-class picker', async () => {
    signIn(['calculators.edit'])
    mockPortfolio({ assets: [] })
    renderPage()
    await userEvent.click((await screen.findAllByRole('button', { name: 'Add asset' }))[0])
    const sheet = await screen.findByRole('dialog')
    await userEvent.click(within(sheet).getAllByRole('button', { name: /Listed Equity/i })[0])
    await waitFor(() =>
      expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Save asset' })).toBeInTheDocument(),
    )
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Save asset' }))
    expect(
      await within(screen.getByRole('dialog')).findByText('Counterparty / borrower name is required'),
    ).toBeInTheDocument()
  })
})
