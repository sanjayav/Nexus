import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { http, HttpResponse } from 'msw'
import { vi } from 'vitest'
import { server } from '../server'
import { TestProviders } from '../providers'
import { ConfirmHost } from '../../ui/ConfirmSheet'
import { endSession, setToken, useAuth } from '../../lib/session'
import SignOutEverywhere from '../../components/settings/SignOutEverywhere'

/** jsdom cannot navigate: record where the session layer sends the browser. */
function stubLocation(pathname: string) {
  const assign = vi.fn()
  const original = window.location
  const { href, origin, protocol, host, hostname, port, search, hash } = original
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: {
      href,
      origin,
      protocol,
      host,
      hostname,
      port,
      search,
      hash,
      pathname,
      assign,
      replace: vi.fn(),
      reload: vi.fn(),
    },
  })
  return { assign, restore: () => Object.defineProperty(window, 'location', { configurable: true, value: original }) }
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
      permissions: ['admin.org'],
    }),
  )
}

function SignedIn() {
  const { isAuthenticated } = useAuth()
  return <output data-testid="signed-in">{String(isAuthenticated)}</output>
}

function renderIt() {
  return render(
    <MemoryRouter>
      <TestProviders>
        <SignedIn />
        <SignOutEverywhere />
        <ConfirmHost />
      </TestProviders>
    </MemoryRouter>,
  )
}

describe('<SignOutEverywhere />', () => {
  let location: ReturnType<typeof stubLocation>
  beforeEach(() => {
    signIn()
    location = stubLocation('/settings')
  })
  afterEach(() => location.restore())

  it('asks first, revokes every session, ends this one and opens sign-in with the explanation', async () => {
    const user = userEvent.setup()
    const calls: string[] = []
    server.use(
      http.delete('/api/auth/sessions', ({ request }) => {
        calls.push(request.method)
        return new HttpResponse(null, { status: 204 })
      }),
    )
    renderIt()
    await user.click(screen.getByTestId('sign-out-everywhere-submit'))
    expect(await screen.findByText('Sign out of all devices?')).toBeInTheDocument()
    expect(calls).toEqual([])
    const buttons = screen.getAllByRole('button', { name: 'Sign out of all devices' })
    await user.click(buttons[buttons.length - 1]!)
    await waitFor(() => expect(screen.getByTestId('signed-in')).toHaveTextContent('false'))
    expect(calls).toEqual(['DELETE'])
    // A full page load, so the signed-out redirect to plain /login cannot win the race.
    expect(location.assign).toHaveBeenCalledWith('/login?signedOut=all')
    expect(localStorage.getItem('aeiforo_token')).toBeNull()
  })

  it('keeps the session when the server refuses', async () => {
    const user = userEvent.setup()
    server.use(
      http.delete('/api/auth/sessions', () => HttpResponse.json({ error: 'down', code: 'internal' }, { status: 500 })),
    )
    renderIt()
    await user.click(screen.getByTestId('sign-out-everywhere-submit'))
    await screen.findByText('Sign out of all devices?')
    const buttons = screen.getAllByRole('button', { name: 'Sign out of all devices' })
    await user.click(buttons[buttons.length - 1]!)
    await waitFor(() =>
      expect(screen.getByTestId('sign-out-everywhere-submit')).not.toHaveAttribute('aria-busy', 'true'),
    )
    expect(screen.getByTestId('signed-in')).toHaveTextContent('true')
    expect(location.assign).not.toHaveBeenCalled()
  })
})

describe('session end → where sign-in opens', () => {
  let location: ReturnType<typeof stubLocation>
  beforeEach(() => {
    signIn()
    location = stubLocation('/settings')
  })
  afterEach(() => location.restore())

  it.each([
    ['signed_out', null],
    ['signed_out_everywhere', '/login?signedOut=all'],
    ['expired', '/login?expired=1'],
  ] as const)('%s → %s', async (reason, destination) => {
    renderIt()
    act(() => endSession(reason))
    await waitFor(() => expect(screen.getByTestId('signed-in')).toHaveTextContent('false'))
    if (destination) expect(location.assign).toHaveBeenCalledWith(destination)
    else expect(location.assign).not.toHaveBeenCalled()
  })
})
