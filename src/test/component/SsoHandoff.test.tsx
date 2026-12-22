import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { http, HttpResponse } from 'msw'
import { vi } from 'vitest'
import { server } from '../server'
import { useSsoHandoff } from '../../app/useSsoHandoff'
import { captureSsoCode, claimSsoCode, resetSsoHandoff, ssoFailureReason } from '../../lib/session/ssoHandoff'
import { ApiError } from '../../lib/http/client'
import type { AuthUser } from '../../lib/api/auth'

const CODE = 'a'.repeat(43)
const USER: AuthUser = {
  id: 'u1',
  orgId: 'o1',
  email: 'sso@example.com',
  name: 'SSO User',
  roles: ['platform_admin'],
  roleNames: ['Platform Admin'],
  permissions: [],
  homeRoute: '/home',
}

function Where() {
  const loc = useLocation()
  return <p data-testid="where">{loc.pathname + loc.search}</p>
}

function Harness({ signIn }: { signIn: (token: string, user?: AuthUser) => Promise<void> }) {
  const pending = useSsoHandoff(signIn)
  return (
    <>
      {pending ? <p>pending</p> : <p>settled</p>}
      <Where />
    </>
  )
}

function renderAt(signIn = vi.fn(() => Promise.resolve())) {
  render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route path="*" element={<Harness signIn={signIn} />} />
      </Routes>
    </MemoryRouter>,
  )
  return signIn
}

describe('SSO hand-off', () => {
  beforeEach(() => {
    resetSsoHandoff()
    window.history.replaceState(null, '', `/?sso_code=${CODE}&utm=1#top`)
  })
  afterAll(() => window.history.replaceState(null, '', '/'))

  it('strips the code from the address bar at once and keeps everything else', () => {
    expect(captureSsoCode()).toBe(true)
    expect(window.location.search).toBe('?utm=1')
    expect(window.location.hash).toBe('#top')
    expect(claimSsoCode()).toBe(CODE)
    // single use: StrictMode's second effect run gets nothing
    expect(claimSsoCode()).toBeNull()
  })

  it('does nothing without a code', () => {
    window.history.replaceState(null, '', '/inbox?x=1')
    expect(captureSsoCode()).toBe(false)
    expect(window.location.search).toBe('?x=1')
  })

  it('exchanges the code same-origin without a Bearer token and starts the session', async () => {
    let seen: { body: unknown; auth: string | null } | null = null
    server.use(
      http.post('/api/auth/sso/exchange', async ({ request }) => {
        seen = { body: await request.json(), auth: request.headers.get('authorization') }
        return HttpResponse.json({
          token: 'jwt-sso',
          expiresAt: new Date(Date.now() + 3600e3).toISOString(),
          user: USER,
        })
      }),
    )
    const signIn = renderAt()
    expect(screen.getByText('pending')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/home'))
    expect(seen).toEqual({ body: { code: CODE }, auth: null })
    expect(signIn).toHaveBeenCalledWith('jwt-sso', USER)
    expect(screen.getByText('settled')).toBeInTheDocument()
  })

  it.each([
    [400, 'sso_code_invalid', 'invalid'],
    [403, 'account_deactivated', 'deactivated'],
    [403, 'tenant_suspended', 'suspended'],
    [500, 'server_error', 'failed'],
  ])('routes a %s %s to /login?sso=%s', async (status, code, reason) => {
    server.use(http.post('/api/auth/sso/exchange', () => HttpResponse.json({ error: 'refused', code }, { status })))
    const signIn = renderAt()
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent(`/login?sso=${reason}`))
    expect(signIn).not.toHaveBeenCalled()
  })

  it('maps unknown failures to the generic notice', () => {
    expect(ssoFailureReason(new Error('offline'))).toBe('failed')
    expect(ssoFailureReason(new ApiError({ status: 400, code: 'sso_code_invalid', message: 'x' }))).toBe('invalid')
  })
})
