/**
 * /data/connectors — the connections, the live catalogue and the CSV import
 * history load; an adapter that uses API keys opens its details sheet; the
 * CSV import runs source → template → file → import; a failed catalogue
 * shows its error and recovers on retry.
 */
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { http, HttpResponse } from 'msw'
import { server } from '../server'
import { TestProviders } from '../providers'
import { setToken } from '../../lib/session'
import Connectors from '../../features/connectors/Connectors'
import type {
  ConnectorAdapterInfo,
  ConnectorConnectionRow,
  ConnectorImportSummary,
  ConnectorTemplate,
} from '../../features/connectors/api'

const CONNECTION: ConnectorConnectionRow = {
  id: 'c1',
  provider: 'netsuite',
  display_name: 'NetSuite — EMEA ledger',
  auth_type: 'api_key',
  base_url: null,
  instance_url: null,
  account_id: null,
  scopes: [],
  status: 'active',
  last_test_at: null,
  last_test_result: null,
  last_sync_at: new Date(Date.now() - 3 * 3600_000).toISOString(),
  last_sync_status: 'complete',
  last_sync_error: null,
  config_json: {},
  created_at: '2026-01-10T00:00:00Z',
  updated_at: '2026-01-10T00:00:00Z',
}

const ADAPTERS: ConnectorAdapterInfo[] = [
  {
    id: 'sap_s4hana',
    name: 'SAP S/4HANA',
    category: 'ERP',
    description: 'Pull fuel and electricity purchases.',
    iconKey: 'erp',
    authType: 'oauth2',
    fieldMappings: [],
    defaultBaseUrl: null,
    docsUrl: null,
    apiKeyFields: null,
    serverConfigured: false,
  },
  {
    id: 'aws',
    name: 'AWS Cost Explorer',
    category: 'Cloud',
    description: 'Pull cloud spend by region.',
    iconKey: 'cloud',
    authType: 'api_key',
    fieldMappings: [{ source: 'TimePeriod.Start', target: 'period_year + period_month' }],
    defaultBaseUrl: null,
    docsUrl: null,
    apiKeyFields: [{ label: 'Access Key ID', key: 'accessKeyId', secret: false }],
    serverConfigured: true,
  },
  {
    id: 'salesforce',
    name: 'Salesforce',
    category: 'CRM',
    description: 'Pull travel and fleet records.',
    iconKey: 'crm',
    authType: 'oauth2',
    fieldMappings: [],
    defaultBaseUrl: null,
    docsUrl: null,
    apiKeyFields: null,
    serverConfigured: true,
  },
]

const TEMPLATE: ConnectorTemplate = {
  id: 't1',
  name: 'SAP — Energy Consumption',
  source: 'sap_s4hana',
  description: 'Cost-centre energy.',
  scope: 2,
  category: 'electricity',
  mapping: { Plant: 'facility_code' },
  required_columns: ['Plant', 'Month', 'Quantity'],
  optional_columns: [],
  emission_factor_lookup: null,
  is_system: true,
  created_at: '2026-01-01T00:00:00Z',
}

const IMPORT: ConnectorImportSummary = {
  id: 'i1',
  template_id: 't1',
  template_name: 'SAP — Energy Consumption',
  template_source: 'sap_s4hana',
  file_name: 'energy-q1.csv',
  rows_total: 120,
  rows_imported: 118,
  rows_failed: 2,
  status: 'complete',
  errors: [],
  imported_by: 'u1',
  imported_by_name: 'Jane Mitchell',
  created_at: '2026-03-02T09:00:00Z',
}

function mockApi(
  state: { connections?: ConnectorConnectionRow[]; imports?: ConnectorImportSummary[]; listFails?: boolean } = {},
) {
  const posted: unknown[] = []
  server.use(
    http.get('/api/connectors/connections', () =>
      state.listFails
        ? HttpResponse.json({ error: 'boom' }, { status: 500 })
        : HttpResponse.json({ connections: state.connections ?? [CONNECTION], adapters: ADAPTERS }),
    ),
    http.get('/api/connectors/imports', () => HttpResponse.json(state.imports ?? [IMPORT])),
    http.get('/api/connectors/templates', () => HttpResponse.json([TEMPLATE])),
    http.post('/api/connectors/import', async ({ request }) => {
      const body = (await request.json()) as { rows: unknown[] }
      posted.push(body)
      return HttpResponse.json({
        ok: true,
        importId: 'i2',
        total: body.rows.length,
        imported: body.rows.length,
        failed: 0,
        errors: [],
      })
    }),
  )
  return posted
}

function signIn() {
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
      permissions: ['data.view', 'data.upload'],
    }),
  )
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/data/connectors']}>
      <TestProviders>
        <Connectors />
      </TestProviders>
    </MemoryRouter>,
  )
}

describe('Connectors', () => {
  beforeEach(signIn)

  it('lists the connections, the live catalogue and the import history', async () => {
    mockApi()
    renderPage()
    const card = await screen.findByRole('link', { name: /NetSuite — EMEA ledger/ })
    expect(card).toHaveAttribute('href', '/data/connectors/c1')
    expect(within(card).getByText('Active')).toBeInTheDocument()

    // Only adapters this deployment can connect get a card; nothing is shown disabled.
    expect(screen.getByRole('heading', { name: 'Salesforce' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Connect' })).toBeEnabled()
    expect(screen.queryByRole('heading', { name: 'SAP S/4HANA' })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'AWS Cost Explorer' })).not.toBeInTheDocument()
    expect(await screen.findByText('energy-q1.csv')).toBeInTheDocument()
  })

  it('shows the empty states when nothing is connected or imported', async () => {
    mockApi({ connections: [], imports: [] })
    renderPage()
    expect(await screen.findByText('No imports yet')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Your connections' })).not.toBeInTheDocument()
  })

  it('keeps a card for a connected adapter even when it cannot be connected anew', async () => {
    mockApi({ connections: [{ ...CONNECTION, provider: 'aws' }] })
    renderPage()
    expect(await screen.findByRole('heading', { name: 'AWS Cost Explorer' })).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: /Manage/ }).length).toBeGreaterThan(0)
  })

  it('shows the empty state when no adapter can be connected on this deployment', async () => {
    server.use(
      http.get('/api/connectors/connections', () =>
        HttpResponse.json({ connections: [], adapters: ADAPTERS.filter((a) => a.id !== 'salesforce') }),
      ),
      http.get('/api/connectors/imports', () => HttpResponse.json([])),
      http.get('/api/connectors/templates', () => HttpResponse.json([TEMPLATE])),
    )
    renderPage()
    expect(await screen.findByText('No integrations available')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Connect' })).not.toBeInTheDocument()
  })

  it('imports a CSV through source, template and file', async () => {
    const posted = mockApi()
    const user = userEvent.setup()
    renderPage()
    await screen.findByRole('link', { name: /NetSuite — EMEA ledger/ })
    await user.click(screen.getAllByRole('button', { name: /Import a CSV/ })[0])

    const sheet = await screen.findByRole('dialog')
    await waitFor(() => expect(within(sheet).getAllByText('1 template').length).toBeGreaterThan(0))
    await user.click(within(sheet).getAllByRole('button', { name: /SAP S\/4HANA/ })[0])
    await user.click(await within(sheet).findByRole('button', { name: /SAP — Energy Consumption/ }))

    const csv = 'Plant,Month,Quantity\nZQ01,2026-01,1200\nZQ01,2026-02,1100\n'
    await user.upload(
      within(sheet).getByLabelText('Choose a CSV file'),
      new File([csv], 'energy.csv', { type: 'text/csv' }),
    )
    await user.click(await within(sheet).findByRole('button', { name: 'Import 2 rows' }))

    expect(await within(sheet).findByText('Import complete')).toBeInTheDocument()
    expect(posted).toHaveLength(1)
    expect(posted[0]).toMatchObject({
      templateId: 't1',
      fileName: 'energy.csv',
      rows: [
        { Plant: 'ZQ01', Month: '2026-01', Quantity: '1200' },
        { Plant: 'ZQ01', Month: '2026-02', Quantity: '1100' },
      ],
    })
  })

  it('shows an error when the catalogue fails and recovers on retry', async () => {
    const state = { listFails: true }
    mockApi(state)
    const user = userEvent.setup()
    renderPage()
    expect(await screen.findByText("Integrations didn't load")).toBeInTheDocument()
    state.listFails = false
    mockApi(state)
    await user.click(screen.getAllByRole('button', { name: /Try again/ })[0])
    expect(await screen.findByRole('link', { name: /NetSuite — EMEA ledger/ })).toBeInTheDocument()
  })
})
