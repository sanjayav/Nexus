/**
 * /admin/system-status — loading, error + retry, the plain-language overall
 * status, and the File storage row read from /api/health.
 */
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { http, HttpResponse, delay } from 'msw'
import { server } from '../server'
import { TestProviders } from '../providers'
import { setToken } from '../../lib/session'
import SystemStatus from '../../features/admin/SystemStatus'

function health(over: Record<string, unknown> = {}) {
  return {
    ok: true,
    timestamp: new Date().toISOString(),
    version: '2.4.0',
    region: 'ap-southeast-1',
    db: { ok: true, latencyMs: 12, schemaVersion: '0042_storage' },
    integrations: {
      email: { configured: true, provider: 'smtp' },
      storage: { configured: true, provider: 'supabase' },
      sso: { configured: false, provider: null },
      ai: { configured: true, provider: 'claude' },
      realtime: { configured: false, provider: null },
      sentry: { configured: true },
      euRegion: { configured: false },
      apacRegion: { configured: true },
      cnRegion: { configured: false },
      sms: { configured: false },
    },
    dataRegions: { primary: 'apac', configured: ['apac'] },
    ...over,
  }
}

function renderPage() {
  return render(
    <MemoryRouter>
      <TestProviders>
        <SystemStatus />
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
afterEach(() => localStorage.clear())

describe('System status page', () => {
  it('shows a loading state, then one overall status for everyone', async () => {
    server.use(
      http.get('/api/health', async () => {
        await delay(50)
        return HttpResponse.json(health())
      }),
    )
    renderPage()
    expect(screen.getAllByRole('status').some((el) => el.getAttribute('aria-busy') === 'true')).toBe(true)
    const overall = await screen.findByTestId('system-overall')
    expect(overall).toHaveAttribute('data-state', 'ok')
    expect(within(overall).getByText('Everything is working')).toBeInTheDocument()
    expect(screen.getByText('0042_storage')).toBeInTheDocument()
  })

  it('lists File storage with its provider, and SMTP email', async () => {
    server.use(http.get('/api/health', () => HttpResponse.json(health())))
    renderPage()
    const services = await screen.findByTestId('system-services')
    const storage = services.querySelector('[data-service="storage"]') as HTMLElement
    expect(within(storage).getByText('File storage')).toBeInTheDocument()
    expect(within(storage).getByText('Supabase Storage')).toBeInTheDocument()
    expect(within(storage).getByText('Set up')).toBeInTheDocument()
    const email = services.querySelector('[data-service="email"]') as HTMLElement
    expect(within(email).getByText('SMTP')).toBeInTheDocument()
  })

  it('falls back to database storage and flags a degraded database', async () => {
    server.use(
      http.get('/api/health', () =>
        HttpResponse.json(
          health({
            ok: false,
            db: { ok: false, error: 'timeout' },
            integrations: { ...health().integrations, storage: { configured: true, provider: 'database' } },
          }),
          { status: 503 },
        ),
      ),
    )
    renderPage()
    expect(await screen.findByTestId('system-overall')).toHaveAttribute('data-state', 'down')
    const storage = screen.getByTestId('system-services').querySelector('[data-service="storage"]') as HTMLElement
    expect(within(storage).getByText('Database')).toBeInTheDocument()
  })

  it('shows an error with retry when the health check is unreachable', async () => {
    let calls = 0
    server.use(
      http.get('/api/health', () => {
        calls += 1
        return calls === 1 ? HttpResponse.json({ error: 'boom' }, { status: 500 }) : HttpResponse.json(health())
      }),
    )
    renderPage()
    expect(await screen.findByText("Couldn't reach the health check")).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /try again|retry/i }))
    expect(await screen.findByTestId('system-overall')).toHaveAttribute('data-state', 'ok')
  })
})
