/**
 * /settings — grouped tab navigation (URL-synced), the Market & compliance
 * form (loading, error + retry, dirty state → save → audited toast) and the
 * Notifications tab (email preference saves at once; channels for admins).
 */
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { http, HttpResponse, delay } from 'msw'
import { server } from '../server'
import { TestProviders } from '../providers'
import { setToken } from '../../lib/session'
import { FRAMEWORKS, FrameworkContext } from '../../lib/frameworks'
import { ConfirmHost } from '../../ui/ConfirmSheet'
import { notify } from '../../ui'
import Settings from '../../features/admin/Settings'

const GRI = FRAMEWORKS.find((f) => f.id === 'gri') ?? FRAMEWORKS[0]

function settingsBody(over: Record<string, unknown> = {}) {
  const settings = {
    org_id: 'o1',
    market: 'global',
    data_residency_region: 'apac',
    icp_number: null,
    mlps_level: null,
    cross_border_status: null,
    ai_enabled: true,
    ai_provider: null,
    timezone: null,
    currency: null,
    fiscal_year_end: null,
    listing_venues: null,
    updated_at: null,
    updated_by: null,
    ...over,
  }
  return {
    settings,
    stored: true,
    effective: {
      default_locale: 'en',
      timezone: 'UTC',
      currency: null,
      fiscal_year_end: '12-31',
      ai_provider: 'anthropic',
    },
    ai: {
      enabled: true,
      disabled_reason: null,
      provider: 'anthropic',
      provider_label: 'Claude',
      model: null,
      configured: true,
      supports: { pdf: true, images: true },
    },
  }
}

function baseHandlers() {
  server.use(
    http.get('/api/auth/mfa/status', () => HttpResponse.json({ enabled: true, enrolled: true, lastUsedAt: null })),
    http.get('/api/org', ({ request }) => {
      const view = new URL(request.url).searchParams.get('view')
      if (view === 'tenant-brand') return HttpResponse.json({ name: 'Aeiforo Energy', logoUrl: null })
      return HttpResponse.json([])
    }),
    http.get('/api/org-settings', () => HttpResponse.json(settingsBody())),
  )
}

function renderPage(path = '/settings') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <TestProviders>
        <FrameworkContext.Provider value={{ active: GRI, setActive: () => {}, enabled: ['gri'], setEnabled: () => {} }}>
          <Settings />
          <ConfirmHost />
        </FrameworkContext.Provider>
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
  baseHandlers()
})
afterEach(() => {
  localStorage.clear()
  vi.restoreAllMocks()
})

describe('Settings page', () => {
  it('groups tabs into organisation-wide and personal, and switches tabs', async () => {
    renderPage()
    const nav = screen.getByRole('tablist')
    expect(within(nav).getByText('Organisation-wide')).toBeInTheDocument()
    expect(within(nav).getByText('Personal')).toBeInTheDocument()
    expect(within(nav).getByRole('tab', { name: /Organisation$/ })).toHaveAttribute('aria-selected', 'true')
    await userEvent.click(within(nav).getByRole('tab', { name: /Market & compliance/ }))
    expect(within(nav).getByRole('tab', { name: /Market & compliance/ })).toHaveAttribute('aria-selected', 'true')
    expect(await screen.findByTestId('residency-value')).toHaveTextContent('Asia-Pacific')
  })

  it('shows market loading, then an error with retry', async () => {
    let calls = 0
    server.use(
      http.get('/api/org-settings', async () => {
        calls += 1
        await delay(30)
        return calls === 1 ? HttpResponse.json({ error: 'boom' }, { status: 500 }) : HttpResponse.json(settingsBody())
      }),
    )
    renderPage('/settings?tab=market')
    expect(screen.getAllByRole('status').some((el) => el.getAttribute('aria-busy') === 'true')).toBe(true)
    expect(await screen.findByText("Couldn't load market settings")).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /try again/i }))
    expect(await screen.findByTestId('residency-value')).toBeInTheDocument()
  })

  it('tracks unsaved market changes and saves only what changed', async () => {
    const success = vi.spyOn(notify, 'success')
    let put: Record<string, unknown> | null = null
    server.use(
      http.put('/api/org-settings', async ({ request }) => {
        put = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({
          ...settingsBody({ market: 'cn' }),
          changes: { market: { from: 'global', to: 'cn' } },
        })
      }),
    )
    renderPage('/settings?tab=market')
    const cn = await screen.findByRole('radio', { name: /Mainland China/ })
    expect(screen.queryByRole('button', { name: 'Save changes' })).not.toBeInTheDocument()

    await userEvent.click(cn)
    expect(cn).toHaveAttribute('aria-checked', 'true')
    expect(await screen.findByText('1 unsaved change')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(put).toEqual({ market: 'cn' }))
    await waitFor(() => expect(success).toHaveBeenCalledWith('Market settings saved · 1 change', expect.anything()))
  })

  it('blocks saving an invalid ICP filing number', async () => {
    renderPage('/settings?tab=market')
    await userEvent.type(await screen.findByLabelText(/ICP/), 'not-a-filing')
    expect(await screen.findByText(/ICP/, { selector: '[id$="-icp-err"]' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled()
  })

  it('saves an email preference at once and lists team channels for admins', async () => {
    let put: Record<string, unknown> | null = null
    server.use(
      http.get('/api/users', ({ request }) => {
        if (new URL(request.url).searchParams.get('action') === 'preferences') {
          return HttpResponse.json({
            email_on_assignment: true,
            email_on_review_request: true,
            email_on_anomaly: false,
            digest_frequency: 'weekly',
            updated_at: null,
          })
        }
        return HttpResponse.json([])
      }),
      http.post('/api/users', async ({ request }) => {
        put = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({
          email_on_assignment: false,
          email_on_review_request: true,
          email_on_anomaly: false,
          digest_frequency: 'weekly',
          updated_at: new Date().toISOString(),
        })
      }),
      http.get('/api/org-webhooks', () => HttpResponse.json({ channels: [], env_fallback_active: false })),
    )
    renderPage('/settings?tab=notifications')
    const toggle = await screen.findByRole('switch', { name: /assigned a disclosure/ })
    expect(toggle).toBeChecked()
    await userEvent.click(toggle)
    await waitFor(() => expect(put).toEqual({ email_on_assignment: false }))
    expect(await screen.findByTestId('save-status')).toHaveAttribute('data-state', 'saved')
    expect(document.querySelectorAll('[data-channel]')).toHaveLength(3)
  })

  it('offers sign-out of every device on the security tab', async () => {
    renderPage('/settings?tab=security')
    expect(await screen.findByTestId('sign-out-everywhere')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sign out of all devices' })).toBeEnabled()
  })
})
