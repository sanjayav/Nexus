import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { http, HttpResponse } from 'msw'
import { vi } from 'vitest'
import { server } from '../server'
import { TestProviders } from '../providers'
import { ThemeProvider } from '../../ui/theme'

const navigateMock = vi.fn()
const signInWithToken = vi.fn(async () => {})
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => navigateMock }
})
vi.mock('../../lib/session', async () => {
  const actual = await vi.importActual<typeof import('../../lib/session')>('../../lib/session')
  return { ...actual, useAuth: () => ({ signInWithToken, user: null, isAuthenticated: false, permissions: [] }) }
})

import SignupVerify from '../../features/auth/SignupVerify'

const ID = '0b5f7d1e-1111-4222-8333-944455556666'
const NEW_USER = {
  id: 'u9',
  orgId: 'o9',
  email: 'lin@harbour.example',
  name: 'Lin Wei',
  roles: ['platform_admin'],
  roleNames: ['Admin'],
  permissions: ['admin.org'],
  homeRoute: '/setup',
}

function pending(over: Partial<{ expiresAt: number; resendAt: number; demo: boolean }> = {}) {
  return {
    verificationId: ID,
    email: 'lin@harbour.example',
    expiresAt: Date.now() + 900_000,
    resendAt: Date.now() + 60_000,
    demo: false,
    ...over,
  }
}

function renderVerify(state: unknown) {
  return render(
    <MemoryRouter initialEntries={[{ pathname: '/signup/verify', state }]}>
      <TestProviders>
        <ThemeProvider>
          <SignupVerify />
        </ThemeProvider>
      </TestProviders>
    </MemoryRouter>,
  )
}

describe('<SignupVerify />', () => {
  beforeEach(() => {
    navigateMock.mockClear()
    signInWithToken.mockClear()
    sessionStorage.clear()
  })

  it('auto-submits a pasted code, signs in and lands on /setup', async () => {
    const user = userEvent.setup()
    let sent: unknown = null
    server.use(
      http.post('/api/auth/signup', async ({ request }) => {
        sent = await request.json()
        expect(new URL(request.url).searchParams.get('action')).toBe('verify')
        return HttpResponse.json({ token: 'tok', expiresAt: '2027-01-01T00:00:00Z', user: NEW_USER }, { status: 201 })
      }),
    )
    renderVerify(pending())
    expect(screen.getByText(/lin@harbour\.example/)).toBeInTheDocument()
    await user.click(screen.getByTestId('code-input'))
    await user.paste('Code: 123 456')
    await waitFor(() => expect(signInWithToken).toHaveBeenCalledWith('tok', NEW_USER))
    expect(sent).toEqual({ verificationId: ID, code: '123456' })
    expect(await screen.findByTestId('signup-success')).toBeInTheDocument()
    await waitFor(() => expect(navigateMock).toHaveBeenCalledWith('/setup', { replace: true }), { timeout: 3000 })
  })

  it('says how many tries are left after a wrong code and clears the boxes', async () => {
    const user = userEvent.setup()
    server.use(
      http.post('/api/auth/signup', () =>
        HttpResponse.json({ error: 'x', code: 'code_invalid', attemptsLeft: 3 }, { status: 400 }),
      ),
    )
    renderVerify(pending())
    await user.type(screen.getByTestId('code-input'), '111111')
    expect(await screen.findByText("That code isn't right. 3 tries left.")).toBeInTheDocument()
    expect(screen.getByTestId('code-input')).toHaveValue('')
  })

  it('counts down to the next resend, then sends a new code', async () => {
    const user = userEvent.setup()
    server.use(
      http.post('/api/auth/signup', ({ request }) => {
        expect(new URL(request.url).searchParams.get('action')).toBe('resend')
        return HttpResponse.json({ verificationId: ID, expiresIn: 900, resendIn: 60 }, { status: 202 })
      }),
    )
    renderVerify(pending({ resendAt: Date.now() + 1_500 }))
    const resend = screen.getByTestId('verify-resend')
    expect(resend).toBeDisabled()
    expect(resend).toHaveTextContent(/send a new code in 0:0[12]/i)
    await waitFor(() => expect(resend).toBeEnabled(), { timeout: 3000 })
    await user.click(resend)
    expect(await screen.findByText(/we sent a new code to lin@harbour\.example/i)).toBeInTheDocument()
    expect(resend).toBeDisabled()
    expect(resend).toHaveTextContent(/[01]:[05]\d/)
  })

  it('honours retryAfter when the server says it is too soon', async () => {
    const user = userEvent.setup()
    server.use(
      http.post('/api/auth/signup', () =>
        HttpResponse.json({ error: 'x', code: 'resend_too_soon', retryAfter: 42 }, { status: 429 }),
      ),
    )
    renderVerify(pending({ resendAt: Date.now() - 1000 }))
    await user.click(screen.getByTestId('verify-resend'))
    expect(await screen.findByText(/wait a moment/i)).toBeInTheDocument()
    expect(screen.getByTestId('verify-resend')).toHaveTextContent(/0:4[12]/)
  })

  it('shows the code as expired when its time runs out', () => {
    renderVerify(pending({ expiresAt: Date.now() - 1000, resendAt: Date.now() - 1000 }))
    expect(screen.getByText(/this code has expired/i)).toBeInTheDocument()
    expect(screen.getByTestId('verify-submit')).toBeDisabled()
    expect(screen.getByTestId('verify-resend')).toBeEnabled()
  })

  it('restarts when the sign-up has expired on the server', async () => {
    const user = userEvent.setup()
    server.use(
      http.post('/api/auth/signup', () =>
        HttpResponse.json({ error: 'x', code: 'verification_expired' }, { status: 410 }),
      ),
    )
    renderVerify(pending())
    await user.type(screen.getByTestId('code-input'), '123456')
    // The verify view animates out before the restart view mounts.
    expect(await screen.findByTestId('signup-restart', {}, { timeout: 3000 })).toBeInTheDocument()
    expect(screen.getByText('This sign-up has expired.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Start again' })).toHaveAttribute('href', '/signup')
  })

  it('shows the development hint only in demo mode, and always offers sign-in', () => {
    const { unmount } = renderVerify(pending({ demo: true }))
    expect(screen.getByTestId('signup-demo-hint')).toHaveTextContent('000000')
    expect(screen.getByTestId('verify-sign-in')).toHaveAttribute('href', '/login')
    unmount()
    renderVerify(pending({ demo: false }))
    expect(screen.queryByTestId('signup-demo-hint')).not.toBeInTheDocument()
  })

  it('without a pending sign-up, explains and offers to start again', () => {
    renderVerify(null)
    expect(screen.getByTestId('signup-restart')).toBeInTheDocument()
    expect(screen.getByTestId('verify-sign-in')).toBeInTheDocument()
  })
})
