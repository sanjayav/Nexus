/**
 * /admin/api-keys — loading, empty, error + retry, and the main flow:
 * generate a key in the sheet → the one-time secret is revealed → revoke.
 */
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { http, HttpResponse, delay } from 'msw'
import { server } from '../server'
import { TestProviders } from '../providers'
import { setToken } from '../../lib/session'
import { ConfirmHost } from '../../ui/ConfirmSheet'
import { notify } from '../../ui'
import ApiKeys from '../../features/admin/ApiKeys'

const SCOPES = ['data.view', 'data.upload', 'reports.view']
const key = (over: Record<string, unknown> = {}) => ({
  id: 'k1',
  name: 'Power BI',
  prefix: 'nx_live_ab12',
  scopes: ['data.view'],
  expiresAt: null,
  lastUsedAt: null,
  isActive: true,
  createdAt: '2026-11-02T08:00:00.000Z',
  ...over,
})

function mockList(handler: () => Response | Promise<Response>) {
  server.use(http.get('/api/admin/api-keys', handler))
}

function renderPage() {
  return render(
    <MemoryRouter>
      <TestProviders>
        <ApiKeys />
        <ConfirmHost />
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
      role: 'SO',
      tenantId: 'o1',
      roles: ['org_admin'],
      roleNames: ['Organisation admin'],
      permissions: ['admin.org'],
      primaryRole: 'org_admin',
      homeRoute: '/',
      isPlatformOperator: false,
    }),
  )
})
afterEach(() => {
  localStorage.clear()
  vi.restoreAllMocks()
})

describe('API keys page', () => {
  it('shows a loading state, then an empty state that opens the generate sheet', async () => {
    mockList(async () => {
      await delay(50)
      return HttpResponse.json({ standardScopes: SCOPES, keys: [] })
    })
    renderPage()
    expect(screen.getAllByRole('status').some((el) => el.getAttribute('aria-busy') === 'true')).toBe(true)
    expect(await screen.findByText('No API keys yet')).toBeInTheDocument()
    const ctas = screen.getAllByRole('button', { name: 'Generate key' })
    await userEvent.click(ctas[ctas.length - 1])
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
  })

  it('shows an error with retry', async () => {
    let calls = 0
    mockList(() => {
      calls += 1
      return calls === 1
        ? HttpResponse.json({ error: 'boom' }, { status: 500 })
        : HttpResponse.json({ standardScopes: SCOPES, keys: [key()] })
    })
    renderPage()
    expect(await screen.findByText("API keys didn't load")).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /try again/i }))
    expect(await screen.findByText('Power BI')).toBeInTheDocument()
  })

  it('generates a key and reveals the secret once', async () => {
    const success = vi.spyOn(notify, 'success')
    let posted: Record<string, unknown> | null = null
    mockList(() => HttpResponse.json({ standardScopes: SCOPES, keys: [] }))
    server.use(
      http.post('/api/admin/api-keys', async ({ request }) => {
        posted = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({
          token: 'nx_live_ab12_SECRETVALUE',
          warning: 'Store it now',
          key: key({ name: 'ERP push' }),
        })
      }),
    )
    renderPage()
    await screen.findByText('No API keys yet')
    await userEvent.click(screen.getAllByRole('button', { name: 'Generate key' })[0])
    const dialog = await screen.findByRole('dialog')

    // A name is required: the sheet stays open and says so.
    await userEvent.click(within(dialog).getByRole('button', { name: 'Generate key' }))
    expect(await within(dialog).findByText('Give the key a name so you can recognise it later.')).toBeInTheDocument()

    await userEvent.type(within(dialog).getByLabelText(/^Name/), 'ERP push')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Generate key' }))

    expect(await screen.findByText('nx_live_ab12_SECRETVALUE')).toBeInTheDocument()
    expect(screen.getByText('Copy your new key “ERP push” now')).toBeInTheDocument()
    expect(posted).toMatchObject({ name: 'ERP push', scopes: ['data.view'] })
    expect(success).toHaveBeenCalled()
  })

  it('revokes a key after confirming', async () => {
    let deleted: string | null = null
    mockList(() => HttpResponse.json({ standardScopes: SCOPES, keys: deleted ? [key({ isActive: false })] : [key()] }))
    server.use(
      http.delete('/api/admin/api-keys', ({ request }) => {
        deleted = new URL(request.url).searchParams.get('id')
        return HttpResponse.json({ ok: true })
      }),
    )
    renderPage()
    const row = (await screen.findByText('Power BI')).closest('tr') as HTMLElement
    await userEvent.click(within(row).getByRole('button', { name: /revoke/i }))
    const sheet = await screen.findByRole('alertdialog')
    await userEvent.click(within(sheet).getByRole('button', { name: /revoke/i }))
    await waitFor(() => expect(deleted).toBe('k1'))
  })
})
