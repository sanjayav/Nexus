/**
 * /admin/targets — loading, empty, error + retry, and the main flow
 * (pathway status for the near-term target; add a target in the sheet;
 * remove one after confirming).
 */
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { http, HttpResponse, delay } from 'msw'
import { server } from '../server'
import { TestProviders } from '../providers'
import { setToken } from '../../lib/session'
import { FRAMEWORKS, FrameworkContext } from '../../lib/frameworks'
import { ConfirmHost } from '../../ui/ConfirmSheet'
import { notify } from '../../ui'
import ClimateTargets from '../../features/analytics/targets/TargetsPage'

const GRI = FRAMEWORKS.find((f) => f.id === 'gri') ?? FRAMEWORKS[0]

function signIn(permissions = ['admin.org', 'analytics.view']) {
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
      permissions,
      primaryRole: 'org_admin',
      homeRoute: '/',
      isPlatformOperator: false,
    }),
  )
}

const row = (over: Record<string, unknown> = {}) => ({
  id: 't1',
  framework_id: 'gri',
  kind: 'sbti_near_term',
  label: 'Near-term 42% by 2030',
  scope_coverage: 'Scope 1+2',
  baseline_year: 2021,
  baseline_value: '12000.00',
  baseline_unit: 'tCO2e',
  target_year: 2030,
  target_reduction_pct: '42.0',
  status: 'validated',
  validated_by: 'SBTi',
  notes: null,
  created_at: '',
  updated_at: '',
  ...over,
})

function mockTargets(handler: () => Response | Promise<Response>) {
  server.use(
    http.get('/api/org', ({ request }) => {
      const view = new URL(request.url).searchParams.get('view')
      if (view === 'targets') return handler()
      return HttpResponse.json([])
    }),
  )
}

function renderPage() {
  return render(
    <MemoryRouter>
      <TestProviders>
        <FrameworkContext.Provider value={{ active: GRI, setActive: () => {}, enabled: ['gri'], setEnabled: () => {} }}>
          <ClimateTargets />
          <ConfirmHost />
        </FrameworkContext.Provider>
      </TestProviders>
    </MemoryRouter>,
  )
}

// Interaction-heavy flows; keep headroom when the suite runs in parallel on a busy machine.
vi.setConfig({ testTimeout: 20_000 })

beforeEach(() => signIn())
afterEach(() => {
  localStorage.clear()
  vi.restoreAllMocks()
})

describe('Climate targets page', () => {
  it('shows a loading state, then an empty state that opens the editor', async () => {
    mockTargets(async () => {
      await delay(50)
      return HttpResponse.json([])
    })
    renderPage()
    expect(screen.getAllByRole('status').some((el) => el.getAttribute('aria-busy') === 'true')).toBe(true)
    await userEvent.click(await screen.findByRole('button', { name: 'Add your first target' }))
    expect(await screen.findByRole('dialog', { name: 'Add climate target' })).toBeInTheDocument()
  })

  it('hides editing for readers without admin rights', async () => {
    signIn(['analytics.view'])
    mockTargets(() => HttpResponse.json([row()]))
    renderPage()
    expect(await screen.findByText('Near-term 42% by 2030', { selector: 'h3' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add target' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Edit target' })).not.toBeInTheDocument()
  })

  it('explains a load failure and recovers on retry', async () => {
    let calls = 0
    mockTargets(() => {
      calls += 1
      return calls === 1 ? HttpResponse.json({ error: 'boom' }, { status: 500 }) : HttpResponse.json([row()])
    })
    renderPage()
    expect(await screen.findByText("Couldn't load targets")).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /retry|try again/i }))
    expect(await screen.findByText('Near-term 42% by 2030', { selector: 'h3' })).toBeInTheDocument()
  })

  it('leads with the pathway status, creates a target and removes one', async () => {
    let rows = [
      row(),
      row({
        id: 't2',
        kind: 'net_zero',
        label: 'Net zero 2050',
        target_year: 2050,
        target_reduction_pct: '90',
        status: 'committed',
      }),
    ]
    const posts: Array<Record<string, unknown>> = []
    mockTargets(() => HttpResponse.json(rows))
    server.use(
      http.post('/api/org', async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>
        posts.push(body)
        if (body.action === 'remove-target') rows = rows.filter((r) => r.id !== body.id)
        if (body.action === 'upsert-target') rows = [...rows, row({ ...body, id: 't3' })]
        return HttpResponse.json({ ok: true, id: 't3' })
      }),
    )
    const success = vi.spyOn(notify, 'success')
    renderPage()

    expect(await screen.findByTestId('targets-lead')).toHaveTextContent(
      /Near-term 42% by 2030 has no approved emissions after its 2021 baseline/,
    )
    expect(screen.getByRole('heading', { name: 'Pathway tracker' })).toBeInTheDocument()
    expect(screen.getAllByText('Awaiting actuals').length).toBeGreaterThan(0)
    // the picker switches the pathway to another target
    await userEvent.click(screen.getByRole('radio', { name: 'Net zero 2050' }))
    expect(screen.getByTestId('targets-lead')).toHaveTextContent(/Net zero 2050/)

    await userEvent.click(screen.getByRole('button', { name: 'Add target' }))
    const sheet = await screen.findByRole('dialog', { name: 'Add climate target' })
    await userEvent.click(within(sheet).getByRole('button', { name: 'Create target' }))
    expect(within(sheet).getByText('Give the target a name.')).toBeInTheDocument()
    await userEvent.type(within(sheet).getByLabelText('Label'), 'Scope 3 supplier target')
    const baseline = within(sheet).getByLabelText('Baseline value')
    await userEvent.clear(baseline)
    await userEvent.type(baseline, '5000')
    await userEvent.click(within(sheet).getByRole('button', { name: 'Create target' }))
    await waitFor(() =>
      expect(posts.find((p) => p.action === 'upsert-target')).toMatchObject({
        label: 'Scope 3 supplier target',
        baseline_value: 5000,
        framework_id: 'gri',
        kind: 'sbti_near_term',
      }),
    )
    await waitFor(() => expect(success).toHaveBeenCalledWith('Target created'))

    const card = screen.getByText('Net zero 2050', { selector: 'h3' }).closest('article') as HTMLElement
    await userEvent.click(within(card).getByRole('button', { name: 'Remove' }))
    await userEvent.click(
      within(await screen.findByRole('alertdialog', { name: /Remove climate target/ })).getByRole('button', {
        name: 'Remove',
      }),
    )
    await waitFor(() => expect(posts.find((p) => p.action === 'remove-target')).toMatchObject({ id: 't2' }))
    await waitFor(() => expect(screen.queryByText('Net zero 2050', { selector: 'h3' })).not.toBeInTheDocument())
  })
})
