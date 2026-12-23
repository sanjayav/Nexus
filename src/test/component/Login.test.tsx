import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { vi } from 'vitest'
import { http, HttpResponse } from 'msw'
import i18n from '../../i18n'
import { server } from '../server'
import { TestProviders } from '../providers'
import { ThemeProvider } from '../../ui/theme'

// Mock useNavigate so we can assert navigation without re-rendering.
const navigateMock = vi.fn()
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => navigateMock }
})

import Login from '../../features/auth/Login'

function renderLogin(path = '/login') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <TestProviders>
        <ThemeProvider>
          <Login />
        </ThemeProvider>
      </TestProviders>
    </MemoryRouter>,
  )
}

describe('<Login />', () => {
  beforeEach(async () => {
    navigateMock.mockClear()
    await i18n.changeLanguage('en')
  })

  it('renders email and password inputs and a sign-in button', () => {
    renderLogin()
    expect(screen.getByLabelText(/email/i)).toBeInTheDocument()
    expect(screen.getByLabelText(/password/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /sign in/i })).toBeInTheDocument()
  })

  it('shows an alert with role="alert" for invalid credentials', async () => {
    const user = userEvent.setup()
    renderLogin()
    await user.type(screen.getByLabelText(/email/i), 'wrong@example.com')
    await user.type(screen.getByLabelText(/password/i), 'badpass')
    fireEvent.submit(screen.getByLabelText(/email/i).closest('form')!)
    await waitFor(() => {
      const alert = screen.getByRole('alert')
      expect(alert).toBeInTheDocument()
    })
  })

  it('navigates to the home route on successful login', async () => {
    const user = userEvent.setup()
    renderLogin()
    await user.type(screen.getByLabelText(/email/i), 'admin@aeiforo.com')
    await user.type(screen.getByLabelText(/password/i), 'demo2026')
    fireEvent.submit(screen.getByLabelText(/email/i).closest('form')!)
    await waitFor(
      () => {
        expect(navigateMock).toHaveBeenCalled()
      },
      { timeout: 3000 },
    )
  })

  it('offers a free trial to newcomers and explains invitations', () => {
    renderLogin()
    expect(screen.getByTestId('start-trial')).toHaveAttribute('href', '/signup')
    expect(screen.getByText(/start a free trial/i)).toBeInTheDocument()
    expect(screen.getByText(/invitation email/i)).toBeInTheDocument()
  })

  it('shows the full brand lockup credits', () => {
    renderLogin()
    expect(
      screen.getAllByRole('group', { name: /powered by aeiforo, in partnership with smartesg/i }).length,
    ).toBeGreaterThan(0)
    const lockup = screen.getAllByRole('group', { name: /powered by aeiforo, in partnership with smartesg/i })[0]
    // The partners are credited in type: both names, and no downscaled raster logo.
    expect(lockup).toHaveTextContent('Powered by Aeiforo')
    expect(lockup).toHaveTextContent('in partnership with SmartESG')
    expect(lockup.querySelectorAll('[data-brand-credit]')).toHaveLength(2)
    expect(document.querySelector('img[src$=".png"]')).toBeNull()
  })

  it('explains a refused single sign-on hand-off', () => {
    renderLogin('/login?sso=invalid')
    expect(screen.getByRole('status')).toHaveTextContent(/expired or was already used/i)
  })

  it('ignores an unknown sso reason', () => {
    renderLogin('/login?sso=<script>')
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('explains calmly that the session ended and the user must sign in again', () => {
    renderLogin('/login?expired=1')
    const notice = screen.getByRole('status')
    expect(notice).toHaveTextContent('For your security, your session has ended. Please sign in again.')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('confirms a sign-out from every device', () => {
    renderLogin('/login?signedOut=all')
    expect(screen.getByRole('status')).toHaveTextContent("You've been signed out on all devices.")
  })

  it("lets the user reveal the password without changing the field's name", async () => {
    const user = userEvent.setup()
    renderLogin()
    const password = screen.getByLabelText(/^password$/i)
    expect(password).toHaveAttribute('type', 'password')
    await user.click(screen.getByRole('button', { name: 'Show what you typed' }))
    expect(password).toHaveAttribute('type', 'text')
    await user.click(screen.getByRole('button', { name: 'Hide what you typed' }))
    expect(password).toHaveAttribute('type', 'password')
  })

  it('warns when Caps Lock is on while typing the password, and ties the warning to the field', () => {
    renderLogin()
    const password = screen.getByLabelText(/^password$/i)
    const capsOn = { key: 'A', modifierCapsLock: true }
    fireEvent.keyDown(password, capsOn)
    const hint = screen.getByTestId('caps-lock-hint')
    expect(hint).toHaveTextContent('Caps Lock is on')
    expect(password.getAttribute('aria-describedby')).toContain(hint.id)
    fireEvent.keyUp(password, { key: 'CapsLock', modifierCapsLock: false })
    return waitFor(() => expect(screen.queryByTestId('caps-lock-hint')).not.toBeInTheDocument())
  })

  it('marks the sign-in button busy while the request is in flight, then confirms before moving on', async () => {
    const user = userEvent.setup()
    renderLogin()
    await user.type(screen.getByLabelText(/email/i), 'admin@aeiforo.com')
    await user.type(screen.getByLabelText(/^password$/i), 'demo2026')
    const button = screen.getByRole('button', { name: /^sign in$/i })
    await user.click(button)
    expect(button).toBeDisabled()
    expect(await screen.findByText('Signed in')).toBeInTheDocument()
    expect(button).toHaveAttribute('data-state', 'success')
    await waitFor(() => expect(navigateMock).toHaveBeenCalled(), { timeout: 3000 })
  })

  it('switches between the dark and light theme from the page', async () => {
    const user = userEvent.setup()
    renderLogin()
    const before = document.documentElement.getAttribute('data-color-mode')
    const toggle = screen.getByTestId('auth-theme')
    expect(toggle).toHaveAccessibleName(before === 'dark' ? 'Switch to Light theme' : 'Switch to Dark theme')
    await user.click(toggle)
    await waitFor(() => expect(document.documentElement.getAttribute('data-color-mode')).not.toBe(before))
  })

  it('keeps the animated brand panel off small screens (it is never fetched there)', () => {
    renderLogin()
    expect(screen.queryByTestId('brand-panel')).not.toBeInTheDocument()
    expect(screen.queryByTestId('brand-canvas')).not.toBeInTheDocument()
  })

  describe('sign-in methods follow GET /api/auth/providers', () => {
    const providers = (phone: boolean) =>
      server.use(http.get('/api/auth/providers', () => HttpResponse.json({ phone })))

    it('offers mobile + SMS code as a secondary action in English when the server can send codes', async () => {
      providers(true)
      const user = userEvent.setup()
      renderLogin()
      await user.click(await screen.findByRole('button', { name: 'Mobile number + SMS code' }))
      expect(await screen.findByTestId('phone-sign-in')).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Back to email sign-in' }))
      expect(await screen.findByLabelText(/password/i)).toBeInTheDocument()
    })

    it('shows e-mail / mobile tabs in Chinese when the server can send codes', async () => {
      providers(true)
      await i18n.changeLanguage('zh')
      renderLogin()
      expect(await screen.findByRole('tab', { name: '手机号' })).toBeInTheDocument()
      expect(screen.getByRole('tab', { name: '邮箱' })).toBeInTheDocument()
    })

    it('offers only e-mail sign-in when the server cannot send codes', async () => {
      let asked = 0
      server.use(
        http.get('/api/auth/providers', () => {
          asked += 1
          return HttpResponse.json({ phone: false })
        }),
      )
      renderLogin()
      await waitFor(() => expect(asked).toBe(1))
      expect(screen.queryByRole('button', { name: 'Mobile number + SMS code' })).not.toBeInTheDocument()
      expect(screen.queryByTestId('phone-sign-in')).not.toBeInTheDocument()
    })

    it('offers no tabs in Chinese when the server cannot send codes, and never workplace-app buttons', async () => {
      let asked = 0
      server.use(
        http.get('/api/auth/providers', () => {
          asked += 1
          return HttpResponse.json({ phone: false })
        }),
      )
      await i18n.changeLanguage('zh')
      renderLogin()
      await waitFor(() => expect(asked).toBe(1))
      expect(screen.queryByRole('tab')).not.toBeInTheDocument()
      for (const name of ['企业微信', '钉钉', '飞书']) expect(screen.queryByText(name)).not.toBeInTheDocument()
      expect(screen.getByLabelText('邮箱')).toBeInTheDocument()
    })

    it('falls back to e-mail only when the providers request fails', async () => {
      server.use(http.get('/api/auth/providers', () => HttpResponse.json({ error: 'down' }, { status: 500 })))
      renderLogin()
      await new Promise((r) => setTimeout(r, 50))
      expect(screen.queryByRole('button', { name: 'Mobile number + SMS code' })).not.toBeInTheDocument()
    })
  })
})
