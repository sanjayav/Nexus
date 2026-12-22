/**
 * FrameworkProvider reads the tenant's enabled frameworks — but only for a
 * signed-in user who has a tenant. A console-only platform operator has none,
 * and the tenant endpoint answers 403 for them.
 */
import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { http, HttpResponse } from 'msw'
import { server } from '../server'
import { TestProviders } from '../providers'
import { isConsoleOnly, setToken } from '../../lib/session'
import { FrameworkProvider } from '../../lib/FrameworkProvider'
import { useFramework } from '../../lib/frameworks'

function Probe() {
  const { enabled } = useFramework()
  return <output data-testid="enabled">{enabled.join(',')}</output>
}

function renderProvider() {
  return render(
    <MemoryRouter>
      <TestProviders>
        <FrameworkProvider>
          <Probe />
        </FrameworkProvider>
      </TestProviders>
    </MemoryRouter>,
  )
}

function signInAs(user: Record<string, unknown>) {
  setToken('test-token')
  localStorage.setItem('aeiforo_auth_user', JSON.stringify(user))
  server.use(http.get('/api/auth/me', () => HttpResponse.json({ ...user, orgId: user['tenantId'] })))
}

function countEnablementReads() {
  let reads = 0
  server.use(
    http.get('/api/org', ({ request }) => {
      if (new URL(request.url).searchParams.get('view') !== 'enabled-frameworks') return HttpResponse.json([])
      reads += 1
      return HttpResponse.json([{ framework_id: 'gri' }])
    }),
  )
  return () => reads
}

describe('isConsoleOnly', () => {
  it('is true only for an operator with no tenant role', () => {
    expect(isConsoleOnly({ isPlatformOperator: true, roles: [] })).toBe(true)
    expect(isConsoleOnly({ isPlatformOperator: true })).toBe(true)
    expect(isConsoleOnly({ isPlatformOperator: true, roles: ['platform_admin'] })).toBe(false)
    expect(isConsoleOnly({ isPlatformOperator: false, roles: [] })).toBe(false)
    expect(isConsoleOnly(null)).toBe(false)
  })
})

describe('FrameworkProvider', () => {
  it('reads the enabled frameworks for a tenant user', async () => {
    signInAs({
      id: 'u1',
      email: 'admin@example.com',
      name: 'Admin',
      role: 'PA',
      tenantId: 'o1',
      roles: ['platform_admin'],
      permissions: ['admin.org'],
    })
    const reads = countEnablementReads()
    renderProvider()
    await waitFor(() => expect(screen.getByTestId('enabled')).toHaveTextContent('gri'))
    expect(reads()).toBeGreaterThan(0)
  })

  it('never asks the tenant endpoint for a console-only operator', async () => {
    signInAs({
      id: 'op1',
      email: 'ops@example.com',
      name: 'Ops',
      role: 'SO',
      tenantId: '',
      roles: [],
      permissions: [],
      isPlatformOperator: true,
    })
    const reads = countEnablementReads()
    renderProvider()
    // Give any query a chance to fire before asserting it did not.
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(reads()).toBe(0)
    expect(screen.getByTestId('enabled')).toHaveTextContent('')
  })
})
