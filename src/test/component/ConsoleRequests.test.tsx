import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { http, HttpResponse } from 'msw'
import { server } from '../server'
import { TestProviders } from '../providers'
import { ConfirmHost } from '../../ui/ConfirmSheet'
import RequestsView from '../../features/platform/views/RequestsView'
import TenantsView from '../../features/platform/views/TenantsView'
import type { TenantRow, UpgradeRequestRow } from '../../features/platform/api'

const DAY = 24 * 60 * 60 * 1000
const inDays = (n: number) => new Date(Date.now() + n * DAY).toISOString()

function requestRow(over: Partial<UpgradeRequestRow> = {}): UpgradeRequestRow {
  return {
    id: 'req-1',
    orgId: 'org-bw',
    orgName: 'Brightwater Utilities',
    orgNameZh: null,
    orgSlug: 'brightwater',
    orgStatus: 'active',
    market: 'global',
    plan: 'trial',
    seatLimit: 10,
    requestedBy: { id: 'u1', name: 'Ana Lima', email: 'trial@brightwater.example' },
    seats: 40,
    message: 'Group roll-out in Q1',
    contactPhone: '+44 20 7946 0000',
    status: 'open',
    notes: null,
    handledBy: null,
    handledAt: null,
    createdAt: inDays(-1),
    signupSource: 'self_serve',
    trialStartedAt: inDays(-78),
    trialEndsAt: inDays(12),
    subscriptionState: 'trial',
    daysLeft: 12,
    upgradeRequested: true,
    ...over,
  }
}

function tenantRow(over: Partial<TenantRow> = {}): TenantRow {
  return {
    id: 't1',
    name: 'Brightwater Utilities',
    nameZh: null,
    legalName: null,
    legalNameZh: null,
    slug: 'brightwater',
    status: 'active',
    plan: 'trial',
    region: 'eu',
    market: 'global',
    residency: null,
    seatLimit: 10,
    uscc: null,
    licensedFrameworks: null,
    createdAt: inDays(-78),
    provisionedAt: inDays(-78),
    suspendedAt: null,
    suspendedReason: null,
    members: 3,
    admins: 1,
    pendingInvites: 0,
    expiredInvites: 0,
    lastActivity: inDays(-1),
    kickoffAt: null,
    setup: { completed: 4, total: 6, kickedOff: true },
    health: [],
    signupSource: 'self_serve',
    trialStartedAt: inDays(-78),
    trialEndsAt: inDays(12),
    subscriptionState: 'trial',
    daysLeft: 12,
    upgradeRequested: true,
    ...over,
  }
}

function renderView(ui: React.ReactNode) {
  return render(
    <MemoryRouter>
      <TestProviders>
        {ui}
        <ConfirmHost />
      </TestProviders>
    </MemoryRouter>,
  )
}

describe('Operator console — full-platform requests', () => {
  let rows: UpgradeRequestRow[]
  let patches: unknown[]
  let tenantPosts: Array<{ query: Record<string, string>; body: unknown }>

  beforeEach(() => {
    rows = [
      requestRow(),
      requestRow({
        id: 'req-2',
        orgId: 'org-k',
        orgName: 'Kestrel Logistics',
        orgSlug: 'kestrel',
        status: 'converted',
        handledBy: { id: 'op', email: 'ops@aeiforo.com' },
        handledAt: inDays(-3),
      }),
    ]
    patches = []
    tenantPosts = []
    server.use(
      http.get('/api/platform/upgrade-requests', () => HttpResponse.json(rows)),
      http.patch('/api/platform/upgrade-requests', async ({ request }) => {
        const body = (await request.json()) as {
          id: string
          status: UpgradeRequestRow['status']
          notes?: string | null
        }
        patches.push(body)
        rows = rows.map((r) => (r.id === body.id ? { ...r, status: body.status, notes: body.notes ?? r.notes } : r))
        return HttpResponse.json({ ...rows.find((r) => r.id === body.id), clientEmailed: true })
      }),
      http.post('/api/platform/tenants', async ({ request }) => {
        const url = new URL(request.url)
        tenantPosts.push({ query: Object.fromEntries(url.searchParams), body: await request.json() })
        return HttpResponse.json(tenantRow({ daysLeft: 42, trialEndsAt: inDays(42) }))
      }),
    )
  })

  async function openFirst() {
    const user = userEvent.setup()
    renderView(<RequestsView />)
    const row = await screen.findByText('Brightwater Utilities')
    expect(screen.queryByText('Kestrel Logistics')).not.toBeInTheDocument()
    await user.click(row)
    const sheet = await screen.findByTestId('request-sheet')
    return { user, sheet }
  }

  it('lists open requests first, with a filter for the rest', async () => {
    const user = userEvent.setup()
    renderView(<RequestsView />)
    const row = (await screen.findByText('Brightwater Utilities')).closest('tr')!
    expect(within(row).getByTestId('trial-badge')).toHaveTextContent('Trial · 12 days left')
    expect(within(row).getByText('Ana Lima')).toBeInTheDocument()
    await user.click(screen.getByRole('radio', { name: /^Converted/ }))
    expect(await screen.findByText('Kestrel Logistics')).toBeInTheDocument()
    expect(screen.queryByText('Brightwater Utilities')).not.toBeInTheDocument()
  })

  it('marks a request as contacted, with the operator notes', async () => {
    const { user, sheet } = await openFirst()
    expect(sheet).toHaveTextContent('trial@brightwater.example')
    expect(sheet).toHaveTextContent('Group roll-out in Q1')
    await user.type(within(sheet).getByLabelText('Operator notes'), 'Called Ana, demo booked')
    await user.click(within(sheet).getByTestId('request-contacted'))
    await waitFor(() =>
      expect(patches).toEqual([{ id: 'req-1', status: 'contacted', notes: 'Called Ana, demo booked' }]),
    )
  })

  it('converts a request with the internal tier and seat limit', async () => {
    const { user, sheet } = await openFirst()
    const form = within(sheet).getByTestId('convert-form')
    expect(within(form).getByTestId('convert-seats')).toHaveValue('40')
    await user.click(within(form).getByRole('radio', { name: 'Enterprise' }))
    await user.clear(within(form).getByTestId('convert-seats'))
    await user.type(within(form).getByTestId('convert-seats'), '60')
    await user.click(within(form).getByTestId('convert-submit'))
    await waitFor(() =>
      expect(patches).toEqual([{ id: 'req-1', status: 'converted', notes: null, convertTo: 'enterprise', seats: 60 }]),
    )
  })

  it('asks before declining', async () => {
    const { user, sheet } = await openFirst()
    await user.click(within(sheet).getByTestId('request-decline'))
    expect(await screen.findByText('Decline the request from Brightwater Utilities?')).toBeInTheDocument()
    expect(patches).toEqual([])
    // The confirmation's own button is the last "Decline" on screen (the sheet's opened it).
    const declines = screen.getAllByRole('button', { name: 'Decline' })
    await user.click(declines[declines.length - 1])
    await waitFor(() => expect(patches).toEqual([{ id: 'req-1', status: 'declined', notes: null }]))
  })

  it('extends the trial by the chosen days with a reason', async () => {
    const { user, sheet } = await openFirst()
    const form = within(sheet).getByTestId('extend-trial-form')
    await user.selectOptions(within(form).getByLabelText('Add'), '30')
    await user.type(within(form).getByLabelText('Reason'), 'Budget approval in January')
    await user.click(within(form).getByTestId('extend-trial-submit'))
    await waitFor(() =>
      expect(tenantPosts).toEqual([
        { query: { id: 'org-bw', action: 'extend-trial' }, body: { days: 30, reason: 'Budget approval in January' } },
      ]),
    )
  })

  it('shows a closed request read-only, with who handled it', async () => {
    const user = userEvent.setup()
    renderView(<RequestsView />)
    await screen.findByText('Brightwater Utilities')
    await user.click(screen.getByRole('radio', { name: /^Converted/ }))
    await user.click(await screen.findByText('Kestrel Logistics'))
    const sheet = await screen.findByTestId('request-sheet')
    expect(sheet).toHaveTextContent('ops@aeiforo.com')
    expect(within(sheet).queryByTestId('convert-form')).not.toBeInTheDocument()
    expect(within(sheet).queryByTestId('request-decline')).not.toBeInTheDocument()
  })
})

describe('Operator console — tenants', () => {
  it('shows trial badges and filters to trialling tenants', async () => {
    const user = userEvent.setup()
    server.use(
      http.get('/api/platform/tenants', () =>
        HttpResponse.json([
          tenantRow(),
          tenantRow({
            id: 't2',
            name: 'Kestrel Logistics',
            slug: 'kestrel',
            subscriptionState: 'trial_expired',
            daysLeft: 0,
            trialEndsAt: inDays(-3),
            upgradeRequested: false,
          }),
          tenantRow({
            id: 't3',
            name: 'Harbour Group',
            slug: 'harbour',
            plan: 'enterprise',
            subscriptionState: 'active',
            daysLeft: null,
            trialEndsAt: null,
            signupSource: 'operator',
            upgradeRequested: false,
          }),
        ]),
      ),
    )
    renderView(<TenantsView openRequests={1} onOpen={() => {}} onProvision={() => {}} onShowRequests={() => {}} />)

    const bright = (await screen.findByText('Brightwater Utilities')).closest('tr')!
    expect(within(bright).getByTestId('trial-badge')).toHaveTextContent(/Trial · 12 days left.*Self-serve/)
    const kestrel = screen.getByText('Kestrel Logistics').closest('tr')!
    expect(within(kestrel).getByTestId('trial-badge')).toHaveTextContent('Trial expired')
    const harbour = screen.getByText('Harbour Group').closest('tr')!
    expect(within(harbour).queryByTestId('trial-badge')).not.toBeInTheDocument()

    await user.click(screen.getByRole('radio', { name: /^Trial/ }))
    await waitFor(() => expect(screen.queryByText('Harbour Group')).not.toBeInTheDocument())
    expect(screen.getByText('Brightwater Utilities')).toBeInTheDocument()
    expect(screen.getByText('Kestrel Logistics')).toBeInTheDocument()
  })
})
