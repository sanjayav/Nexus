import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { http, HttpResponse } from 'msw'
import { vi } from 'vitest'
import type { ReactNode } from 'react'
import { server } from '../server'
import { TestProviders } from '../providers'
import { request } from '../../lib/http/client'
import type { BillingViewDto, SubscriptionDto, UpgradeRequestDto } from '../../features/subscription/api'

const navigateMock = vi.fn()
const refreshUser = vi.fn(async () => {})
const session: { subscription: Partial<SubscriptionDto> | null } = { subscription: null }

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => navigateMock }
})
vi.mock('../../lib/session', async () => {
  const actual = await vi.importActual<typeof import('../../lib/session')>('../../lib/session')
  return {
    ...actual,
    useAuth: () => ({
      user: {
        id: 'u1',
        orgId: 'o1',
        email: 'ana@example-utilities.example',
        name: 'Ana',
        roles: ['platform_admin'],
        permissions: ['admin.org'],
        subscription: session.subscription,
      },
      isAuthenticated: true,
      permissions: ['admin.org'],
      refreshUser,
    }),
  }
})

import TrialNotices from '../../features/subscription/TrialNotices'
import WorkspaceAccessPage from '../../features/subscription/WorkspaceAccessPage'

const DAY = 24 * 60 * 60 * 1000
const inDays = (n: number) => new Date(Date.now() + n * DAY).toISOString()

function sub(over: Partial<SubscriptionDto> = {}): SubscriptionDto {
  return {
    plan: 'trial',
    state: 'trial',
    trialEndsAt: inDays(40),
    daysLeft: 40,
    upgradeRequested: false,
    trialStartedAt: inDays(-50),
    signupSource: 'self_serve',
    ...over,
  }
}

const OPEN: UpgradeRequestDto = {
  id: 'r1',
  status: 'open',
  seats: 25,
  message: 'Rolling out to the group',
  contactPhone: '+86 21 5555 0100',
  createdAt: new Date().toISOString(),
  requestedBy: { id: 'u1', name: 'Ana Lima', email: 'ana@example-utilities.example' },
}

function wrap(ui: ReactNode) {
  return render(
    <MemoryRouter>
      <TestProviders>{ui}</TestProviders>
    </MemoryRouter>,
  )
}

const slot = (banner: ReactNode) => <div data-testid="shell-slot">{banner}</div>

beforeEach(() => {
  navigateMock.mockClear()
  refreshUser.mockClear()
  sessionStorage.clear()
  session.subscription = null
})

describe('<TrialNotices />', () => {
  it('shows a calm, dismissible banner while the trial runs', async () => {
    const user = userEvent.setup()
    session.subscription = sub({ daysLeft: 40 })
    wrap(<TrialNotices slot={slot} />)
    const banner = screen.getByTestId('trial-banner')
    expect(banner).toHaveAttribute('data-state', 'calm')
    expect(banner).toHaveTextContent('Free trial — 40 days left')
    expect(banner).toHaveTextContent("Request the full platform whenever you're ready.")
    await user.click(screen.getByTestId('trial-banner-cta'))
    expect(navigateMock).toHaveBeenCalledWith('/settings/workspace-access')
    await user.click(screen.getByRole('button', { name: 'Close' }))
    await waitFor(() => expect(screen.queryByTestId('trial-banner')).not.toBeInTheDocument())
  })

  it('turns urgent in the last week and cannot be dismissed', () => {
    session.subscription = sub({ daysLeft: 5, trialEndsAt: inDays(5) })
    wrap(<TrialNotices slot={slot} />)
    const banner = screen.getByTestId('trial-banner')
    expect(banner).toHaveAttribute('data-state', 'urgent')
    expect(banner).toHaveTextContent('Free trial — 5 days left')
    expect(banner).toHaveTextContent(/your trial ends on/i)
    expect(screen.queryByRole('button', { name: 'Close' })).not.toBeInTheDocument()
  })

  it('says the request is with the team once it has been sent', () => {
    session.subscription = sub({ daysLeft: 3, upgradeRequested: true })
    wrap(<TrialNotices slot={slot} />)
    expect(screen.getByTestId('trial-banner')).toHaveTextContent('Your request for the full platform is with our team.')
    expect(screen.getByTestId('trial-banner-cta')).toHaveTextContent('View request')
  })

  it('explains read-only once the trial has ended', () => {
    session.subscription = sub({ state: 'trial_expired', daysLeft: 0, trialEndsAt: inDays(-2) })
    wrap(<TrialNotices slot={slot} />)
    const banner = screen.getByTestId('trial-banner')
    expect(banner).toHaveAttribute('data-state', 'expired')
    expect(banner).toHaveTextContent('Your free trial has ended')
    expect(banner).toHaveTextContent('This organisation is read-only.')
  })

  it('shows nothing for the full platform or a trial without an end date', () => {
    session.subscription = sub({ plan: 'enterprise', state: 'active', daysLeft: null, trialEndsAt: null })
    const { unmount } = wrap(<TrialNotices slot={slot} />)
    expect(screen.queryByTestId('trial-banner')).not.toBeInTheDocument()
    unmount()
    session.subscription = sub({ daysLeft: null, trialEndsAt: null, signupSource: 'operator' })
    wrap(<TrialNotices slot={slot} />)
    expect(screen.queryByTestId('trial-banner')).not.toBeInTheDocument()
  })

  it('opens the read-only notice once per session when a change is refused with 402', async () => {
    const user = userEvent.setup()
    session.subscription = sub({ state: 'trial_expired', daysLeft: 0, trialEndsAt: inDays(-2) })
    server.use(
      http.post('/api/org', () =>
        HttpResponse.json({ error: 'Trial ended', code: 'trial_expired', trialEndsAt: inDays(-2) }, { status: 402 }),
      ),
    )
    wrap(<TrialNotices slot={slot} />)

    await act(async () => {
      await request('/org', { method: 'POST', json: { action: 'noop' } }).catch(() => undefined)
    })
    expect(await screen.findByRole('dialog')).toHaveTextContent('This organisation is read-only')
    await user.click(screen.getByTestId('read-only-cta'))
    expect(navigateMock).toHaveBeenCalledWith('/settings/workspace-access')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

    await act(async () => {
      await request('/org', { method: 'POST', json: { action: 'noop' } }).catch(() => undefined)
    })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

describe('<WorkspaceAccessPage />', () => {
  function billingView(view: BillingViewDto) {
    server.use(http.get('/api/billing', () => HttpResponse.json(view)))
  }

  it('shows the days left and sends a request for the full platform', async () => {
    const user = userEvent.setup()
    let sent: unknown = null
    const trial = sub({ daysLeft: 12, trialEndsAt: inDays(12), trialStartedAt: inDays(-78) })
    let view: BillingViewDto = { subscription: trial, openRequest: null, canRequest: true }
    server.use(
      http.get('/api/billing', () => HttpResponse.json(view)),
      http.post('/api/billing', async ({ request: req }) => {
        sent = await req.json()
        view = { subscription: { ...trial, upgradeRequested: true }, openRequest: OPEN, canRequest: false }
        return HttpResponse.json(
          { request: OPEN, subscription: view.subscription, salesNotified: true, confirmationSent: true },
          { status: 201 },
        )
      }),
    )
    wrap(<WorkspaceAccessPage />)

    const status = await screen.findByTestId('trial-status')
    expect(status).toHaveAttribute('data-state', 'trial')
    expect(status).toHaveTextContent('Day 79 of 90')
    expect(screen.getByText('What the full platform gives you')).toBeInTheDocument()
    expect(document.body).not.toHaveTextContent(/price|upgrade|plan\b/i)

    await user.type(screen.getByTestId('request-seats'), '25')
    await user.type(screen.getByTestId('request-message'), 'Rolling out to the group')
    await user.click(screen.getByTestId('request-submit'))

    expect(await screen.findByTestId('open-request')).toHaveTextContent('Request sent')
    expect(sent).toEqual({ seats: 25, contactPhone: null, message: 'Rolling out to the group' })
    expect(refreshUser).toHaveBeenCalled()
  })

  it('validates the optional fields before sending', async () => {
    const user = userEvent.setup()
    const post = vi.fn()
    billingView({ subscription: sub(), openRequest: null, canRequest: true })
    server.use(
      http.post('/api/billing', () => {
        post()
        return HttpResponse.json({}, { status: 201 })
      }),
    )
    wrap(<WorkspaceAccessPage />)
    await user.type(await screen.findByLabelText('Contact phone'), 'call me')
    await user.click(screen.getByTestId('request-submit'))
    expect(await screen.findByText('Use digits, spaces and + ( ) - only.')).toBeInTheDocument()
    expect(post).not.toHaveBeenCalled()
  })

  it('shows the open request instead of the form', async () => {
    billingView({
      subscription: sub({ upgradeRequested: true }),
      openRequest: { ...OPEN, status: 'contacted' },
      canRequest: false,
    })
    wrap(<WorkspaceAccessPage />)
    const open = await screen.findByTestId('open-request')
    expect(open).toHaveAttribute('data-status', 'contacted')
    expect(open).toHaveTextContent('Sent by Ana Lima')
    expect(open).toHaveTextContent('In discussion')
    expect(screen.queryByTestId('request-form')).not.toBeInTheDocument()
  })

  it('tells an organisation on the full platform there is nothing to request', async () => {
    billingView({
      subscription: sub({ plan: 'enterprise', state: 'active', daysLeft: null, trialEndsAt: null }),
      openRequest: null,
      canRequest: false,
    })
    wrap(<WorkspaceAccessPage />)
    expect(await screen.findByTestId('trial-status')).toHaveAttribute('data-state', 'full')
    expect(screen.getByText('Your organisation has the full platform')).toBeInTheDocument()
    expect(screen.queryByTestId('request-form')).not.toBeInTheDocument()
    expect(document.body).not.toHaveTextContent(/enterprise/i)
  })

  it('names the administrators to a member who cannot request', async () => {
    billingView({
      subscription: sub({ state: 'trial_expired', daysLeft: 0, trialEndsAt: inDays(-1) }),
      openRequest: null,
      canRequest: false,
    })
    server.use(
      http.get('/api/org', ({ request: req }) =>
        new URL(req.url).searchParams.get('view') === 'members'
          ? HttpResponse.json([
              {
                id: 'm1',
                user_id: 'u1',
                entity_id: 'e1',
                email: 'mei@sample-logistics.example',
                name: 'Mei Chen',
                role: 'platform_admin',
                created_at: '2026-01-01',
              },
              {
                id: 'm2',
                user_id: 'u2',
                entity_id: 'e1',
                email: 'tom@sample-logistics.example',
                name: 'Tom Ward',
                role: 'data_contributor',
                created_at: '2026-01-01',
              },
            ])
          : HttpResponse.json([]),
      ),
    )
    wrap(<WorkspaceAccessPage />)
    expect(await screen.findByTestId('trial-status')).toHaveAttribute('data-state', 'expired')
    const notAllowed = await screen.findByTestId('request-not-allowed')
    await waitFor(() =>
      expect(notAllowed).toHaveTextContent('Ask Mei Chen, your organisation administrator, to send the request.'),
    )
    expect(notAllowed).not.toHaveTextContent('Tom Ward')
  })

  it('offers a retry when the trial details cannot be loaded', async () => {
    server.use(http.get('/api/billing', () => HttpResponse.json({ error: 'down', code: 'internal' }, { status: 500 })))
    wrap(<WorkspaceAccessPage />)
    expect(await screen.findByText("We couldn't load your trial details.")).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /try again|retry/i })).toBeInTheDocument()
  })
})
