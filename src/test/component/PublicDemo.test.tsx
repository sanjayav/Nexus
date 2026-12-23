/**
 * The read-only public demo in the SPA: the sign-in page's "Explore the demo
 * workspace" picker (one click, no password), the persistent shell banner of
 * a demo session, and the dialog a refused write (403 demo_read_only) opens.
 */
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { http, HttpResponse } from 'msw'
import { vi } from 'vitest'
import type { ReactNode } from 'react'
import i18n from '../../i18n'
import { server } from '../server'
import { TestProviders } from '../providers'
import { ThemeProvider } from '../../ui/theme'
import { request } from '../../lib/http/client'

const navigateMock = vi.fn()
const logoutMock = vi.fn()
const session: { publicDemo: boolean; mockAuth: boolean } = { publicDemo: true, mockAuth: false }

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => navigateMock }
})
vi.mock('../../lib/session', async () => {
  const actual = await vi.importActual<typeof import('../../lib/session')>('../../lib/session')
  return {
    ...actual,
    useAuth: () =>
      session.mockAuth
        ? {
            user: {
              id: 'u-maya',
              email: 'maya@aeiforo.com',
              name: 'Maya Prasert',
              role: 'FM',
              tenantId: 'o-demo',
              roles: ['data_contributor'],
              permissions: ['dashboard.view'],
              publicDemo: session.publicDemo,
            },
            isAuthenticated: true,
            permissions: ['dashboard.view'],
            logout: logoutMock,
            refreshUser: async () => {},
            signInWithToken: async () => {},
          }
        : actual.useAuth(),
  }
})

import Login from '../../features/auth/Login'
import DemoNotices from '../../features/subscription/DemoNotices'

const PERSONAS = [
  {
    id: '00000000-0000-0000-0000-000000000100',
    name: 'Jane Mitchell',
    role: 'platform_admin',
    roleLabel: 'Platform Admin',
  },
  {
    id: '00000000-0000-0000-0000-000000000201',
    name: 'Maya Prasert',
    role: 'data_contributor',
    roleLabel: 'Data Contributor',
  },
]

const MAYA = {
  id: '00000000-0000-0000-0000-000000000201',
  orgId: '00000000-0000-0000-0000-000000000001',
  email: 'maya@aeiforo.com',
  name: 'Maya Prasert',
  roles: ['data_contributor'],
  roleNames: ['Data Contributor'],
  permissions: ['dashboard.view', 'mytasks.view'],
  homeRoute: '/',
  publicDemo: true,
}

function wrap(ui: ReactNode) {
  return render(
    <MemoryRouter initialEntries={['/login']}>
      <TestProviders>
        <ThemeProvider>{ui}</ThemeProvider>
      </TestProviders>
    </MemoryRouter>,
  )
}

const slot = (banner: ReactNode) => <div data-testid="shell-slot">{banner}</div>

beforeEach(async () => {
  navigateMock.mockClear()
  logoutMock.mockClear()
  session.publicDemo = true
  session.mockAuth = false
  localStorage.clear()
  await i18n.changeLanguage('en')
})

describe('sign-in page: explore the demo workspace', () => {
  it('is hidden when the deployment has no public demo', async () => {
    wrap(<Login />)
    expect(await screen.findByLabelText(/email/i)).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByTestId('demo-explore')).not.toBeInTheDocument())
  })

  it('opens a persona picker and signs in with one click, without a password', async () => {
    const user = userEvent.setup()
    let posted: unknown = null
    let loginCalled = false
    server.use(
      http.get('/api/auth/demo', () => HttpResponse.json({ enabled: true, personas: PERSONAS })),
      http.post('/api/auth/demo', async ({ request: req }) => {
        posted = await req.json()
        return HttpResponse.json({ token: 'demo-jwt', expiresAt: new Date().toISOString(), user: MAYA })
      }),
      http.post('/api/auth/login', () => {
        loginCalled = true
        return HttpResponse.json({ error: 'no' }, { status: 401 })
      }),
    )
    wrap(<Login />)
    const toggle = await screen.findByTestId('demo-explore-toggle')
    expect(toggle).toHaveTextContent('Explore the demo workspace')
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByTestId('demo-personas')).not.toBeInTheDocument()

    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    const list = await screen.findByTestId('demo-personas')
    expect(within(list).getAllByRole('button')).toHaveLength(2)
    expect(list).toHaveTextContent('Platform Admin')
    expect(list).toHaveTextContent('Jane Mitchell')

    await user.click(within(list).getByRole('button', { name: 'Explore as Maya Prasert, Data Contributor' }))
    await waitFor(() => expect(navigateMock).toHaveBeenCalledWith('/', { replace: true }))
    expect(posted).toEqual({ userId: '00000000-0000-0000-0000-000000000201' })
    expect(loginCalled).toBe(false)
    expect(localStorage.getItem('aeiforo_token')).toBe('demo-jwt')
  })

  it('reports a refused persona and stays on the sign-in page', async () => {
    const user = userEvent.setup()
    server.use(
      http.get('/api/auth/demo', () => HttpResponse.json({ enabled: true, personas: PERSONAS })),
      http.post('/api/auth/demo', () =>
        HttpResponse.json(
          { error: 'This demo role is not available. Choose another one.', code: 'demo_persona_not_found' },
          { status: 404 },
        ),
      ),
    )
    wrap(<Login />)
    await user.click(await screen.findByTestId('demo-explore-toggle'))
    await user.click(await screen.findByRole('button', { name: /Explore as Jane Mitchell/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent('This demo role is not available')
    expect(navigateMock).not.toHaveBeenCalled()
  })

  it('speaks Chinese in a Chinese session', async () => {
    await i18n.changeLanguage('zh')
    server.use(
      http.get('/api/auth/demo', () =>
        HttpResponse.json({
          enabled: true,
          personas: [{ ...PERSONAS[1], roleLabel: '填报人' }],
        }),
      ),
    )
    const user = userEvent.setup()
    wrap(<Login />)
    const toggle = await screen.findByTestId('demo-explore-toggle')
    expect(toggle).toHaveTextContent('体验演示环境')
    await user.click(toggle)
    expect(await screen.findByRole('button', { name: '以Maya Prasert（填报人）身份体验' })).toBeInTheDocument()
  })
})

describe('<DemoNotices />', () => {
  beforeEach(() => {
    session.mockAuth = true
  })

  it('shows the read-only banner with the way to a real trial', async () => {
    const user = userEvent.setup()
    wrap(<DemoNotices slot={slot} />)
    const banner = screen.getByTestId('demo-banner')
    expect(banner).toHaveTextContent('Demo workspace — read-only.')
    expect(screen.getByTestId('demo-banner-cta')).toHaveTextContent('Start your free 90-day trial')
    await user.click(screen.getByTestId('demo-banner-cta'))
    // /signup signs the visitor out of the demo itself (App.tsx), so no sign-out races the navigation.
    expect(navigateMock).toHaveBeenCalledWith('/signup')
  })

  it('renders nothing outside a demo session', () => {
    session.publicDemo = false
    wrap(<DemoNotices slot={slot} />)
    expect(screen.queryByTestId('shell-slot')).not.toBeInTheDocument()
    expect(screen.queryByTestId('demo-banner')).not.toBeInTheDocument()
  })

  it('opens a calm dialog when a write is refused with 403 demo_read_only', async () => {
    const user = userEvent.setup()
    server.use(
      http.post('/api/org', () =>
        HttpResponse.json({ error: 'This is a read-only demo.', code: 'demo_read_only' }, { status: 403 }),
      ),
    )
    wrap(<DemoNotices slot={slot} />)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    await act(async () => {
      await request('/org', { method: 'POST', json: { action: 'noop' } }).catch(() => undefined)
    })
    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent('This is a read-only demo')
    expect(dialog).toHaveTextContent('Start your free 90-day trial to use Nexus with your own data.')
    await user.click(screen.getByTestId('demo-keep-exploring'))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(navigateMock).not.toHaveBeenCalled()

    // Every refused write explains itself again; "Start free trial" leaves the demo for /signup.
    await act(async () => {
      await request('/org', { method: 'POST', json: { action: 'noop' } }).catch(() => undefined)
    })
    await user.click(await screen.findByTestId('demo-start-trial'))
    expect(navigateMock).toHaveBeenCalledWith('/signup')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('a 403 for a missing permission is not the demo dialog', async () => {
    server.use(http.post('/api/org', () => HttpResponse.json({ error: 'No', code: 'forbidden' }, { status: 403 })))
    wrap(<DemoNotices slot={slot} />)
    await act(async () => {
      await request('/org', { method: 'POST', json: { action: 'noop' } }).catch(() => undefined)
    })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('is in Chinese for a Chinese session', async () => {
    await i18n.changeLanguage('zh')
    wrap(<DemoNotices slot={slot} />)
    expect(screen.getByTestId('demo-banner')).toHaveTextContent('演示环境，只读。')
    expect(screen.getByTestId('demo-banner-cta')).toHaveTextContent('开始 90 天免费试用')
  })
})
