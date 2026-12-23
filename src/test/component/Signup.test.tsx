import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { http, HttpResponse } from 'msw'
import { vi } from 'vitest'
import { server } from '../server'
import { TestProviders } from '../providers'
import { ThemeProvider } from '../../ui/theme'

const navigateMock = vi.fn()
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => navigateMock }
})

import Signup from '../../features/auth/Signup'

function renderSignup() {
  return render(
    <MemoryRouter>
      <TestProviders>
        <ThemeProvider>
          <Signup />
        </ThemeProvider>
      </TestProviders>
    </MemoryRouter>,
  )
}

async function fillValid(user: ReturnType<typeof userEvent.setup>, overrides: { email?: string } = {}) {
  await user.type(screen.getByLabelText('Your name'), 'Lin Wei')
  await user.type(screen.getByLabelText('Work email'), overrides.email ?? 'lin@harbour.example')
  await user.type(screen.getByLabelText('Organisation name'), 'Harbour Energy')
  await user.type(screen.getByLabelText('Password'), 'correct-horse')
  await user.click(screen.getByTestId('signup-consent'))
}

describe('<Signup />', () => {
  beforeEach(() => {
    navigateMock.mockClear()
    sessionStorage.clear()
  })

  it('validates every field on submit and sends nothing', async () => {
    const user = userEvent.setup()
    const calls = vi.fn()
    server.use(
      http.post('/api/auth/signup', () => {
        calls()
        return HttpResponse.json({}, { status: 202 })
      }),
    )
    renderSignup()
    await user.click(screen.getByTestId('signup-submit'))
    expect(screen.getByText('Enter your name.')).toBeInTheDocument()
    expect(screen.getByText('Enter a valid work email address.')).toBeInTheDocument()
    expect(screen.getByText(/enter your organisation's name/i)).toBeInTheDocument()
    expect(screen.getByText(/use at least 8 characters/i)).toBeInTheDocument()
    expect(screen.getByText('Please agree to the terms to continue.')).toBeInTheDocument()
    expect(calls).not.toHaveBeenCalled()
  })

  it('ticks the password rule live', async () => {
    const user = userEvent.setup()
    renderSignup()
    const rule = screen.getByText('At least 8 characters').closest('li')
    expect(rule).toHaveAttribute('data-ok', 'false')
    await user.type(screen.getByLabelText('Password'), '12345678')
    expect(rule).toHaveAttribute('data-ok', 'true')
  })

  it('shows the PIPL notice for a mainland China organisation and switches the language to Chinese', async () => {
    const user = userEvent.setup()
    renderSignup()
    expect(screen.queryByTestId('signup-pipl')).not.toBeInTheDocument()
    await user.click(screen.getByLabelText(/mainland china/i))
    expect(screen.getByTestId('signup-pipl')).toHaveTextContent(/Personal Information Protection Law/)
    expect(screen.getByRole('radio', { name: '简体中文' })).toHaveAttribute('aria-checked', 'true')
  })

  it('starts the sign-up and moves on to the code with the pending verification', async () => {
    const user = userEvent.setup()
    let body: Record<string, unknown> = {}
    server.use(
      http.post('/api/auth/signup', async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>
        return HttpResponse.json(
          { verificationId: '0b5f7d1e-1111-4222-8333-944455556666', expiresIn: 900, resendIn: 60, demo: true },
          { status: 202 },
        )
      }),
    )
    renderSignup()
    await fillValid(user, { email: 'Lin@Harbour.example' })
    await user.click(screen.getByTestId('signup-submit'))
    await waitFor(() =>
      expect(navigateMock).toHaveBeenCalledWith(
        '/signup/verify',
        expect.objectContaining({
          state: expect.objectContaining({
            verificationId: '0b5f7d1e-1111-4222-8333-944455556666',
            email: 'lin@harbour.example',
            demo: true,
          }),
        }),
      ),
    )
    expect(body).toMatchObject({
      name: 'Lin Wei',
      email: 'lin@harbour.example',
      company: 'Harbour Energy',
      market: 'global',
      locale: 'en',
      consent: true,
    })
    expect(JSON.parse(sessionStorage.getItem('nexus.signup.pending') ?? '{}')).toMatchObject({
      email: 'lin@harbour.example',
    })
  })

  it.each([
    [{ status: 422, code: 'consent_required' }, 'Please agree to the terms to continue.'],
    [{ status: 400, code: 'invalid_input', fields: { email: 'invalid_format' } }, 'Enter a valid work email address.'],
    [{ status: 503, code: 'email_not_configured' }, /email delivery isn't set up/i],
    [{ status: 503, code: 'region_unavailable' }, /isn't available in this region/i],
    [{ status: 502, code: 'send_failed' }, /couldn't send the verification email/i],
    [{ status: 429, code: 'rate_limited' }, /too many sign-up attempts/i],
  ])('explains %o', async (reply, text) => {
    const user = userEvent.setup()
    const { status, ...rest } = reply
    server.use(http.post('/api/auth/signup', () => HttpResponse.json({ error: 'server text', ...rest }, { status })))
    renderSignup()
    await fillValid(user)
    await user.click(screen.getByTestId('signup-submit'))
    expect(await screen.findByText(text)).toBeInTheDocument()
    expect(navigateMock).not.toHaveBeenCalled()
  })

  it('always offers sign-in and explains invitations', () => {
    renderSignup()
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login')
    expect(screen.getByText(/invitation email instead/i)).toBeInTheDocument()
  })
})
