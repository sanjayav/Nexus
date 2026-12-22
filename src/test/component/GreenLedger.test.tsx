/**
 * /data/green-ledger — the Scope 2 coverage leads, then the certificate and
 * carbon credit records; read-only without data.upload; empty year; error +
 * retry; adding a certificate validates then posts; retiring a held credit
 * sends only the retirement fields.
 */
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { http, HttpResponse } from 'msw'
import { server } from '../server'
import { TestProviders } from '../providers'
import { setToken } from '../../lib/session'
import { ConfirmHost } from '../../ui/ConfirmSheet'
import GreenLedger from '../../features/green-ledger/GreenLedger'
import type { CarbonCredit, GreenCertificate, GreenLedgerTotals } from '../../features/green-ledger/api'

const CERT: GreenCertificate = {
  id: 'g1',
  instrument_type: 'gec',
  mwh: 41768,
  period_start: '2026-01-01',
  period_end: '2026-06-30',
  certificate_id: 'GEC-2026-0001',
  facility_id: null,
  entity_id: null,
  supplier: '江苏电力交易中心',
  energy_source: 'wind',
  province: '江苏',
  evidence_id: null,
  notes: null,
  created_at: '2026-01-02T00:00:00Z',
  updated_at: '2026-01-02T00:00:00Z',
}

const CREDIT: CarbonCredit = {
  id: 'k1',
  standard: 'GS',
  tco2e: 3500,
  vintage: 2025,
  registry_id: 'GS-11807-2025',
  project_name: 'Clean cookstoves Rwanda',
  project_type: 'cookstoves',
  retired: false,
  retired_on: null,
  reporting_year: 2026,
  purpose: null,
  evidence_id: null,
  notes: null,
  created_at: '2026-01-02T00:00:00Z',
  updated_at: '2026-01-02T00:00:00Z',
}

function totals(certs: GreenCertificate[], credits: CarbonCredit[]): GreenLedgerTotals {
  const mwh = certs.reduce((s, c) => s + c.mwh, 0)
  const retired = credits.filter((c) => c.retired).reduce((s, c) => s + c.tco2e, 0)
  return {
    year: 2026,
    certificates: { total_mwh: mwh, by_type: mwh ? { gec: mwh } : {} },
    credits: { retired_tco2e: retired, ccer_retired_tco2e: 0, by_standard: {}, by_vintage: {} },
    market_based_scope2: {
      purchased_mwh: 400000,
      certified_mwh: mwh,
      applied_certified_mwh: mwh,
      residual_mwh: 400000 - mwh,
      residual_factor_kg_per_kwh: 0.5703,
      market_based_tco2e: (400000 - mwh) * 0.5703,
      note: '',
    },
    cn_sse_climate: {
      carbon_credits_retired_tco2e: retired,
      ccer_retired_tco2e: 0,
      green_certificate_mwh: mwh,
      green_power_trade_mwh: 0,
      renewable_share_pct: mwh ? (mwh / 400000) * 100 : null,
    },
  }
}

interface State {
  certs: GreenCertificate[]
  credits: CarbonCredit[]
  fail?: boolean
}

function mockLedger(state: State) {
  const writes: Array<{ method: string; url: string; body: unknown }> = []
  server.use(
    http.get('/api/green-certificates', () =>
      state.fail
        ? HttpResponse.json({ error: 'boom' }, { status: 500 })
        : HttpResponse.json({
            year: 2026,
            certificates: state.certs,
            credits: state.credits,
            totals: totals(state.certs, state.credits),
          }),
    ),
    http.post('/api/green-certificates', async ({ request }) => {
      const body = (await request.json()) as Omit<GreenCertificate, 'id' | 'created_at' | 'updated_at'>
      writes.push({ method: 'POST', url: request.url, body })
      const certificate = { ...CERT, ...body, id: 'g2' }
      state.certs = [...state.certs, certificate]
      return HttpResponse.json({ certificate })
    }),
    http.put('/api/green-certificates', async ({ request }) => {
      const body = (await request.json()) as Partial<CarbonCredit>
      writes.push({ method: 'PUT', url: request.url, body })
      state.credits = state.credits.map((c) => (c.id === 'k1' ? { ...c, ...body } : c))
      return HttpResponse.json({ credit: state.credits[0] })
    }),
  )
  return writes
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

function renderPage(path = '/data/green-ledger?year=2026') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <TestProviders>
        <GreenLedger />
        <ConfirmHost />
      </TestProviders>
    </MemoryRouter>,
  )
}

describe('Green power & credits', () => {
  it('leads with Scope 2 coverage, then lists the certificates', async () => {
    signIn(['data.view', 'data.upload'])
    mockLedger({ certs: [CERT], credits: [CREDIT] })
    renderPage()
    expect(await screen.findByText('Purchased electricity covered by certificates · FY2026')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Market-based Scope 2' })).toBeInTheDocument()
    const records = screen.getByRole('heading', { name: 'Ledger records' }).closest('section') as HTMLElement
    expect(within(records).getByText('GEC-2026-0001')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add certificate' })).toBeInTheDocument()
  })

  it('is read-only without upload rights', async () => {
    signIn(['data.view'])
    mockLedger({ certs: [CERT], credits: [] })
    renderPage()
    await screen.findByText('GEC-2026-0001')
    expect(screen.queryByRole('button', { name: 'Add certificate' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /More actions for/ })).not.toBeInTheDocument()
  })

  it('shows an empty year with a way to add the first record', async () => {
    signIn(['data.view', 'data.upload'])
    mockLedger({ certs: [], credits: [] })
    renderPage()
    expect(await screen.findByText('No certificates for this year')).toBeInTheDocument()
  })

  it('shows an error and recovers on retry', async () => {
    signIn(['data.view', 'data.upload'])
    const state: State = { certs: [CERT], credits: [], fail: true }
    mockLedger(state)
    const user = userEvent.setup()
    renderPage()
    expect(await screen.findByText("Couldn't load the ledger")).toBeInTheDocument()
    state.fail = false
    await user.click(screen.getByRole('button', { name: /Try again/ }))
    expect(await screen.findByText('GEC-2026-0001')).toBeInTheDocument()
  })

  it('validates a new certificate, then saves it', async () => {
    signIn(['data.view', 'data.upload'])
    const writes = mockLedger({ certs: [], credits: [] })
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole('button', { name: 'Add certificate' }))
    const sheet = await screen.findByRole('dialog')
    await user.click(within(sheet).getByRole('button', { name: 'Add certificate' }))
    expect(within(sheet).getByText('Enter a volume above zero.')).toBeInTheDocument()
    expect(writes).toHaveLength(0)

    await user.type(within(sheet).getByLabelText(/Volume \(MWh\)/), '1,250')
    await user.type(within(sheet).getByLabelText(/Certificate ID/), 'GEC-2026-0099')
    await user.click(within(sheet).getByRole('button', { name: 'Add certificate' }))

    await waitFor(() => expect(writes).toHaveLength(1))
    expect(writes[0].body).toMatchObject({
      kind: 'eac',
      instrument_type: 'gec',
      mwh: 1250,
      certificate_id: 'GEC-2026-0099',
    })
    expect(await screen.findByText('GEC-2026-0099')).toBeInTheDocument()
  })

  it('retires a held carbon credit', async () => {
    signIn(['data.view', 'data.upload'])
    const writes = mockLedger({ certs: [], credits: [CREDIT] })
    const user = userEvent.setup()
    renderPage('/data/green-ledger?year=2026&tab=credits')
    await user.click(await screen.findByRole('button', { name: 'More actions for GS-11807-2025' }))
    await user.click(await screen.findByRole('menuitem', { name: /Retire credits/ }))
    const sheet = await screen.findByRole('dialog')
    await user.type(within(sheet).getByLabelText(/Purpose/), 'Voluntary Scope 1 offset')
    await user.click(within(sheet).getByRole('button', { name: 'Mark as retired' }))

    await waitFor(() => expect(writes).toHaveLength(1))
    expect(writes[0].method).toBe('PUT')
    expect(new URL(writes[0].url).searchParams.get('id')).toBe('k1')
    expect(writes[0].body).toEqual({
      retired: true,
      retired_on: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) as string,
      purpose: 'Voluntary Scope 1 offset',
    })
  })
})
