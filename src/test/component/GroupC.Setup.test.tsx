/**
 * /setup — loading, error + retry, the guided hero (steps left, next step),
 * saving a step advances to the next, and the celebratory complete state.
 */
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { http, HttpResponse, delay } from 'msw'
import { server } from '../server'
import { TestProviders } from '../providers'
import { setToken } from '../../lib/session'
import type { SetupChecklistState, SetupStepKey } from '../../lib/api/tenancy'
import SetupPage from '../../features/onboarding/SetupPage'

const ORDER: SetupStepKey[] = ['profile', 'entities', 'period', 'roles', 'invite', 'assign', 'kickoff']

function state(done: SetupStepKey[] = [], over: Partial<SetupChecklistState> = {}): SetupChecklistState {
  return {
    orgId: 'o1',
    market: 'global',
    steps: ORDER.map((key) => ({ key, done: done.includes(key), missing: [] })),
    completed: done.length,
    total: 7,
    readyForKickoff: false,
    kickoffAt: null,
    kickoffYear: null,
    year: 2026,
    profile: {
      name: '',
      nameZh: null,
      legalName: '',
      legalNameZh: null,
      uscc: null,
      stockCodeA: null,
      stockCodeH: null,
      listingVenue: null,
      industry: null,
      consolidationMethod: null,
      country: null,
    },
    licensedFrameworks: null,
    enabledFrameworks: ['gri'],
    availableFrameworks: ['gri'],
    periods: [],
    ...over,
  }
}

function signIn() {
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
      permissions: ['admin.org', 'admin.users'],
      primaryRole: 'org_admin',
      homeRoute: '/',
      isPlatformOperator: false,
    }),
  )
}

function renderPage(path = '/setup') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <TestProviders>
        <SetupPage />
      </TestProviders>
    </MemoryRouter>,
  )
}

vi.setConfig({ testTimeout: 20_000 })
beforeEach(() => signIn())
afterEach(() => {
  localStorage.clear()
})

describe('Setup checklist', () => {
  it('shows a loading state, then the steps left and the one next step', async () => {
    server.use(
      http.get('/api/setup-checklist', async () => {
        await delay(50)
        return HttpResponse.json(state())
      }),
    )
    renderPage()
    expect(screen.getAllByRole('status').some((el) => el.getAttribute('aria-busy') === 'true')).toBe(true)
    expect(await screen.findByRole('heading', { name: '7 steps to data collection' })).toBeInTheDocument()
    expect(screen.getByTestId('setup-progress')).toHaveTextContent('0 of 7 done')
    expect(screen.getByText(/Next up: Organisation details/)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Organisation details', level: 2 })).toBeInTheDocument()
  })

  it('explains a load failure and recovers on retry', async () => {
    let failing = true
    server.use(
      http.get('/api/setup-checklist', () =>
        failing ? HttpResponse.json({ error: 'boom' }, { status: 500 }) : HttpResponse.json(state(['profile'])),
      ),
    )
    renderPage()
    expect(await screen.findByText("We couldn't load your setup progress.")).toBeInTheDocument()
    failing = false
    await userEvent.click(screen.getByRole('button', { name: /try again|retry/i }))
    expect(await screen.findByRole('heading', { name: '6 steps to data collection' })).toBeInTheDocument()
  })

  it('validates, saves the organisation details and moves on to the structure step', async () => {
    const posted: Array<Record<string, unknown>> = []
    server.use(
      http.get('/api/setup-checklist', () => HttpResponse.json(state())),
      http.post('/api/setup-checklist', async ({ request }) => {
        posted.push((await request.json()) as Record<string, unknown>)
        return HttpResponse.json(state(['profile']))
      }),
    )
    renderPage()
    const save = await screen.findByTestId('setup-save-profile')
    await userEvent.click(save)
    expect(posted).toHaveLength(0)
    expect(screen.getByText('Fix the highlighted fields to continue.', { exact: false })).toBeInTheDocument()

    // A global organisation is not asked for China-only identifiers.
    expect(screen.queryByLabelText(/Unified social credit code/)).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Legal name in Chinese')).not.toBeInTheDocument()
    await userEvent.type(screen.getByLabelText('Legal name'), 'Brightwater Holdings Ltd')
    await userEvent.type(screen.getByLabelText('Short name'), 'Brightwater')
    await userEvent.click(screen.getByRole('radio', { name: /Operational control/ }))
    await userEvent.click(save)

    expect(await screen.findByRole('heading', { name: 'Organisation structure', level: 2 })).toBeInTheDocument()
    expect(posted[0]).toMatchObject({
      action: 'profile',
      name: 'Brightwater',
      legalName: 'Brightwater Holdings Ltd',
      consolidationMethod: 'operational_control',
    })
    expect(screen.getByTestId('setup-progress')).toHaveTextContent('1 of 7 done')
  })

  it('asks a global organisation for Chinese identifiers only on request', async () => {
    server.use(http.get('/api/setup-checklist', () => HttpResponse.json(state())))
    renderPage()
    await userEvent.click(await screen.findByTestId('setup-add-china-details'))
    expect(screen.getByLabelText('Unified social credit code (optional)')).toBeInTheDocument()
    expect(screen.getByLabelText(/A-share/)).toBeInTheDocument()
  })

  it('requires the Chinese legal name and USCC for a mainland organisation', async () => {
    server.use(http.get('/api/setup-checklist', () => HttpResponse.json(state([], { market: 'cn' }))))
    renderPage()
    await screen.findByTestId('setup-save-profile')
    expect(screen.queryByTestId('setup-add-china-details')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Legal name (as on the business licence)')).toBeInTheDocument()
    expect(screen.getByLabelText('Unified social credit code')).toBeInTheDocument()
  })

  it('celebrates a finished setup and offers the next places to go', async () => {
    server.use(
      http.get('/api/setup-checklist', () =>
        HttpResponse.json(
          state(ORDER, {
            readyForKickoff: true,
            kickoffAt: '2026-03-01T08:00:00Z',
            kickoffYear: 2026,
            notified: 4,
          }),
        ),
      ),
    )
    renderPage()
    const done = await screen.findByTestId('setup-complete')
    expect(within(done).getByText('Data collection for 2026 has started.')).toBeInTheDocument()
    expect(within(done).getByRole('button', { name: 'Open assignments' })).toBeInTheDocument()
    expect(within(done).getByText('4 contributors were notified.', { exact: false })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Continue' })).not.toBeInTheDocument()
  })
})
