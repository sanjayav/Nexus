/**
 * /admin/scim — loading, empty, error + retry, and the main flow: generate a
 * token with a default role → the bearer token is revealed once → revoke.
 */
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { http, HttpResponse, delay } from 'msw'
import { server } from '../server'
import { TestProviders } from '../providers'
import { setToken } from '../../lib/session'
import { ConfirmHost } from '../../ui/ConfirmSheet'
import ScimTokens from '../../features/admin/ScimTokens'

const token = (over: Record<string, unknown> = {}) => ({
  id: 's1',
  prefix: 'scim_7f3a',
  defaultRoleSlug: 'viewer',
  isActive: true,
  createdAt: '2026-11-02T08:00:00.000Z',
  lastUsedAt: null,
  ...over,
})

function mockList(handler: () => Response | Promise<Response>) {
  server.use(http.get('/api/admin/scim-tokens', handler))
}

function renderPage() {
  return render(
    <MemoryRouter>
      <TestProviders>
        <ScimTokens />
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
      permissions: ['admin.org', 'admin.users'],
      primaryRole: 'org_admin',
      homeRoute: '/',
      isPlatformOperator: false,
    }),
  )
})
afterEach(() => localStorage.clear())

describe('SCIM provisioning page', () => {
  it('shows a loading state, then the empty state and the IdP setup guide', async () => {
    mockList(async () => {
      await delay(50)
      return HttpResponse.json([])
    })
    renderPage()
    expect(screen.getAllByRole('status').some((el) => el.getAttribute('aria-busy') === 'true')).toBe(true)
    expect(await screen.findByText('No SCIM tokens yet')).toBeInTheDocument()
    expect(screen.getByTestId('scim-base-url').textContent).toMatch(/\/scim\/v2$/)
  })

  it('shows an error with retry', async () => {
    let calls = 0
    mockList(() => {
      calls += 1
      return calls === 1 ? HttpResponse.json({ error: 'boom' }, { status: 500 }) : HttpResponse.json([token()])
    })
    renderPage()
    expect(await screen.findByText("SCIM tokens didn't load")).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /try again/i }))
    expect(await screen.findByText(/scim_7f3a/)).toBeInTheDocument()
  })

  it('generates a token for the chosen default role and reveals it once', async () => {
    let posted: Record<string, unknown> | null = null
    mockList(() => HttpResponse.json([]))
    server.use(
      http.post('/api/admin/scim-tokens', async ({ request }) => {
        posted = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({
          ...token({ id: 's2', prefix: 'scim_99aa', defaultRoleSlug: 'analyst' }),
          token: 'scim_99aa_SECRET',
          warning: 'Store it now',
        })
      }),
    )
    renderPage()
    await screen.findByText('No SCIM tokens yet')
    await userEvent.selectOptions(screen.getByLabelText('Default role'), 'analyst')
    await userEvent.click(screen.getByRole('button', { name: 'Generate token' }))
    expect(await screen.findByText('scim_99aa_SECRET')).toBeInTheDocument()
    expect(screen.getByText('Copy your new SCIM token now')).toBeInTheDocument()
    expect(posted).toEqual({ defaultRoleSlug: 'analyst' })
  })

  it('revokes a token after confirming', async () => {
    let deleted: string | null = null
    mockList(() => HttpResponse.json([token()]))
    server.use(
      http.delete('/api/admin/scim-tokens', ({ request }) => {
        deleted = new URL(request.url).searchParams.get('id')
        return HttpResponse.json({ ok: true })
      }),
    )
    renderPage()
    const row = (await screen.findByText(/scim_7f3a/)).closest('tr') as HTMLElement
    await userEvent.click(within(row).getByRole('button', { name: /revoke/i }))
    const sheet = await screen.findByRole('alertdialog')
    await userEvent.click(within(sheet).getByRole('button', { name: 'Revoke token' }))
    await waitFor(() => expect(deleted).toBe('s1'))
  })
})
