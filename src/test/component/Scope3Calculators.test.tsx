/**
 * /calculators/scope3 — opens on category 1, validates inputs, computes with
 * the org's emission-factor library and shows where the factor came from,
 * blocks saving a result that used the placeholder factor, and shows the
 * built-in reference factor for methods that carry their own.
 */
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { http, HttpResponse } from 'msw'
import { server } from '../server'
import { TestProviders } from '../providers'
import { setToken } from '../../lib/session'
import Scope3Calculators from '../../features/calculators/Scope3Calculators'

const STEEL = {
  scope: 3,
  category: 'Cat 1 - Purchased goods',
  fuel_or_activity: 'steel',
  region: 'GLOBAL',
  unit: 'kgCO2e/kg',
  co2e_per_unit: 1.85,
  source: 'DEFRA',
  source_version: '2024',
}

function mockFactors(rows: unknown[]) {
  server.use(
    http.get('/api/emission-factors', () => HttpResponse.json(rows)),
    http.get('/api/org-settings', () => HttpResponse.json({ settings: { market: 'global' } })),
  )
}

function renderPage(path = '/calculators/scope3') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <TestProviders>
        <Scope3Calculators />
      </TestProviders>
    </MemoryRouter>,
  )
}

async function chooseAverageData() {
  await userEvent.click(screen.getByRole('radio', { name: /Average-data/ }))
  await userEvent.type(screen.getByLabelText(/Quantity purchased/), '10')
  await userEvent.selectOptions(screen.getByLabelText(/Material type/), 'steel')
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
      permissions: ['calculators.edit'],
    }),
  )
})

describe('Scope 3 calculators', () => {
  it('opens on category 1 with an empty result that explains the flow', () => {
    mockFactors([])
    renderPage()
    expect(screen.getByRole('heading', { level: 2, name: 'Purchased Goods & Services' })).toBeInTheDocument()
    expect(screen.getByText('Choose the method you have data for.')).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: /Supplier-specific/ })).toHaveAttribute('aria-checked', 'true')
  })

  it('flags missing inputs instead of computing', async () => {
    mockFactors([])
    renderPage()
    await userEvent.click(screen.getByRole('button', { name: 'Compute' }))
    expect(await screen.findByText('Enter a value.')).toBeInTheDocument()
    expect(screen.getByLabelText(/Supplier-reported tCO2e/)).toHaveAttribute('aria-invalid', 'true')
  })

  it('computes with a library factor and shows its provenance', async () => {
    mockFactors([STEEL])
    renderPage()
    await chooseAverageData()
    await userEvent.click(screen.getByRole('button', { name: 'Compute' }))
    expect(await screen.findByText('Emission factor used')).toBeInTheDocument()
    expect(screen.getByText(/^1\.85/)).toBeInTheDocument()
    expect(screen.getByText('steel')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Save to activity data/ })).toBeEnabled()
  })

  it('blocks saving a result that used the placeholder factor', async () => {
    mockFactors([])
    renderPage()
    await chooseAverageData()
    await userEvent.click(screen.getByRole('button', { name: 'Compute' }))
    expect(await screen.findByText('No matching emission factor in your library')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Save to activity data/ })).toBeDisabled()
  })

  it('shows the built-in reference factor for a linked category', async () => {
    mockFactors([])
    renderPage('/calculators/scope3?category=scope3_cat06')
    expect(screen.getByRole('heading', { level: 2, name: 'Business Travel' })).toBeInTheDocument()
    await userEvent.selectOptions(screen.getByLabelText(/Travel mode/), 'flight_short_haul')
    await userEvent.type(screen.getByLabelText(/Passenger-km/), '1200{Enter}')
    const provenance = (await screen.findByText('Emission factor used')).closest('div') as HTMLElement
    expect(within(provenance).getByText('Built-in reference factor')).toBeInTheDocument()
    expect(within(provenance).getByText('kgCO₂e/pkm')).toBeInTheDocument()
  })
})
