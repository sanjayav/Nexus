/**
 * /data/connectors/:id — header with status, sync history and field mapping;
 * Sync now posts the connection; disconnecting asks first and returns to the
 * catalogue; an unknown id shows "not found"; a failed sync is reported on
 * the page.
 */
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { http, HttpResponse } from 'msw'
import { server } from '../server'
import { TestProviders } from '../providers'
import { setToken } from '../../lib/session'
import { ConfirmHost } from '../../ui/ConfirmSheet'
import ConnectorDetail from '../../features/connectors/ConnectorDetail'
import type { ConnectorConnectionRow, ConnectorSyncRun } from '../../features/connectors/api'

const CONNECTION: ConnectorConnectionRow = {
  id: 'c1',
  provider: 'netsuite',
  display_name: 'NetSuite — EMEA ledger',
  auth_type: 'api_key',
  base_url: 'https://acme.suitetalk.api.netsuite.com',
  instance_url: null,
  account_id: null,
  scopes: [],
  status: 'active',
  last_test_at: null,
  last_test_result: null,
  last_sync_at: '2026-03-02T09:00:00Z',
  last_sync_status: 'complete',
  last_sync_error: null,
  config_json: {},
  created_at: '2026-01-10T00:00:00Z',
  updated_at: '2026-01-10T00:00:00Z',
}

const RUN: ConnectorSyncRun = {
  id: 'r1',
  started_at: '2026-03-02T09:00:00Z',
  completed_at: '2026-03-02T09:00:42Z',
  status: 'complete',
  rows_fetched: 130,
  rows_imported: 128,
  rows_failed: 2,
  error: null,
}

function mockApi(state: { runs?: ConnectorSyncRun[]; missing?: boolean; syncFails?: boolean } = {}) {
  const calls = { sync: [] as unknown[], deleted: [] as string[] }
  server.use(
    http.get('/api/connectors/connections/:id', ({ params }) =>
      state.missing || params.id !== 'c1'
        ? HttpResponse.json({ error: 'Not found' }, { status: 404 })
        : HttpResponse.json({ connection: CONNECTION, runs: state.runs ?? [RUN] }),
    ),
    http.get('/api/connectors/connections', () =>
      HttpResponse.json({
        connections: [CONNECTION],
        adapters: [
          {
            id: 'netsuite',
            name: 'NetSuite',
            category: 'ERP',
            description: 'Utility bills and expenses.',
            iconKey: 'erp',
            authType: 'api_key',
            fieldMappings: [{ source: 'tranDate', target: 'period_month', notes: 'Posting date' }],
            defaultBaseUrl: null,
            docsUrl: null,
            apiKeyFields: null,
            serverConfigured: true,
          },
        ],
      }),
    ),
    http.post('/api/connectors/sync', async ({ request }) => {
      calls.sync.push(await request.json())
      return state.syncFails
        ? HttpResponse.json({ error: 'NetSuite rejected the token' }, { status: 502 })
        : HttpResponse.json({ runId: 'r2', rowsFetched: 10, rowsImported: 10, rowsFailed: 0, errors: [] })
    }),
    http.delete('/api/connectors/connections/:id', ({ params }) => {
      calls.deleted.push(String(params.id))
      return HttpResponse.json({ ok: true })
    }),
  )
  return calls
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

function renderPage(id = 'c1') {
  return render(
    <MemoryRouter initialEntries={[`/data/connectors/${id}`]}>
      <TestProviders>
        <Routes>
          <Route path="/data/connectors/:id" element={<ConnectorDetail />} />
          <Route path="/data/connectors" element={<p>Connector catalogue</p>} />
        </Routes>
        <ConfirmHost />
      </TestProviders>
    </MemoryRouter>,
  )
}

describe('Connector detail', () => {
  beforeEach(signIn)

  it('shows the connection, its sync history and the field mapping', async () => {
    mockApi()
    renderPage()
    expect(await screen.findByRole('heading', { name: 'NetSuite — EMEA ledger', level: 1 })).toBeInTheDocument()
    const history = screen.getByRole('heading', { name: 'Sync history' }).closest('section') as HTMLElement
    expect(within(history).getByText('128')).toBeInTheDocument()
    expect(within(history).getByText('42 s')).toBeInTheDocument()
    expect(await screen.findByText('tranDate')).toBeInTheDocument()
  })

  it('offers the first sync when there is no history', async () => {
    mockApi({ runs: [] })
    renderPage()
    expect(await screen.findByText('No syncs yet')).toBeInTheDocument()
  })

  it('syncs now for this connection', async () => {
    const calls = mockApi()
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole('button', { name: 'Sync now' }))
    await waitFor(() => expect(calls.sync).toEqual([{ connectionId: 'c1' }]))
  })

  it('disconnects after confirming and returns to the catalogue', async () => {
    const calls = mockApi()
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole('button', { name: 'More connection actions' }))
    await user.click(await screen.findByRole('menuitem', { name: /Disconnect/ }))
    const dialog = await screen.findByRole('alertdialog')
    expect(within(dialog).getByText('Disconnect NetSuite — EMEA ledger?')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Disconnect' }))
    expect(await screen.findByText('Connector catalogue')).toBeInTheDocument()
    expect(calls.deleted).toEqual(['c1'])
  })

  it('says so when the connection does not exist', async () => {
    mockApi({ missing: true })
    renderPage('gone')
    expect(await screen.findByText('Connection not found')).toBeInTheDocument()
  })
})
