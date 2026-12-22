/**
 * /admin/materiality — loading, empty, error + retry and the main flow
 * (score a topic → full-row save; finalise from the header → counts toast).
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
import MaterialityPage from '../../features/analytics/materiality/MaterialityPage'

const GRI = FRAMEWORKS.find((f) => f.id === 'gri') ?? FRAMEWORKS[0]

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
      permissions: ['admin.org', 'analytics.view'],
      primaryRole: 'org_admin',
      homeRoute: '/',
      isPlatformOperator: false,
    }),
  )
}

const topic = (over: Record<string, unknown>) => ({
  id: 't1',
  framework_id: 'gri',
  topic_name: 'E1 Climate Change',
  topic_category: 'Environmental',
  linked_gri_codes: [],
  impact_score: null,
  financial_score: null,
  likelihood: null,
  severity: null,
  time_horizon: null,
  is_material: null,
  threshold: '3.0',
  dma_status: 'identified',
  rationale: null,
  ...over,
})

function mockMarket() {
  server.use(
    http.get('/api/org-settings', () => HttpResponse.json({ settings: { market: 'global' }, ai: { enabled: false } })),
  )
}

function renderPage() {
  return render(
    <MemoryRouter>
      <TestProviders>
        <FrameworkContext.Provider value={{ active: GRI, setActive: () => {}, enabled: ['gri'], setEnabled: () => {} }}>
          <MaterialityPage />
          <ConfirmHost />
        </FrameworkContext.Provider>
      </TestProviders>
    </MemoryRouter>,
  )
}

// Interaction-heavy flows; keep headroom when the suite runs in parallel on a busy machine.
vi.setConfig({ testTimeout: 20_000 })

beforeEach(() => {
  signIn()
  mockMarket()
})
afterEach(() => {
  localStorage.clear()
  vi.restoreAllMocks()
})

describe('Materiality page', () => {
  it('shows a loading state, then the empty scope with topic presets', async () => {
    server.use(
      http.get('/api/materiality', async () => {
        await delay(50)
        return HttpResponse.json({ topics: [], iros: [], stakeholders: [] })
      }),
    )
    renderPage()
    expect(screen.getByRole('heading', { name: 'Materiality assessment' })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveAttribute('aria-busy', 'true')
    expect(await screen.findByText(/No topics in scope yet/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /E1 Climate change|E1 Climate Change/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Finalise assessment' })).toBeDisabled()
  })

  it('explains a load failure and recovers on retry', async () => {
    let calls = 0
    server.use(
      http.get('/api/materiality', () => {
        calls += 1
        return calls === 1
          ? HttpResponse.json({ error: 'database unavailable' }, { status: 500 })
          : HttpResponse.json({ topics: [topic({})], iros: [], stakeholders: [] })
      }),
    )
    renderPage()
    expect(await screen.findByText("Couldn't load the materiality assessment")).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /retry|try again/i }))
    expect(await screen.findByText(/0 of 1 topics are scored/)).toBeInTheDocument()
  })

  it('saves the whole row when a score changes and finalises from the header', async () => {
    const posts: Array<Record<string, unknown>> = []
    let topics = [topic({ impact_score: '4' })]
    server.use(
      http.get('/api/materiality', () => HttpResponse.json({ topics, iros: [], stakeholders: [] })),
      http.post('/api/materiality', async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>
        posts.push(body)
        topics = [topic({ ...body })]
        return HttpResponse.json({ ok: true })
      }),
      http.post('/api/materiality/finalize', () =>
        HttpResponse.json({
          ok: true,
          count: 1,
          topics: [{ id: 't1', topic_name: 'E1 Climate Change', is_material: true }],
        }),
      ),
    )
    const success = vi.spyOn(notify, 'success')
    renderPage()

    const row = (await screen.findByLabelText(/Financial score for/)).closest('tr')
    expect(row).not.toBeNull()
    await userEvent.selectOptions(within(row as HTMLElement).getByLabelText(/Financial score for/), '5')
    await waitFor(() => expect(posts).toHaveLength(1))
    expect(posts[0]).toMatchObject({
      id: 't1',
      impact_score: 4,
      financial_score: 5,
      dma_status: 'assessed',
      topic_category: 'Environmental',
    })

    await userEvent.click(screen.getByRole('button', { name: 'Finalise assessment' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText(/1 of 1 topics are scored/)).toBeInTheDocument()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Finalise assessment' }))
    await waitFor(() =>
      expect(success).toHaveBeenCalledWith('Materiality verdict finalised', {
        description: '1 material · 0 not material',
      }),
    )
  })

  it('switches to the matrix with a table fallback for every scored topic', async () => {
    server.use(
      http.get('/api/materiality', () =>
        HttpResponse.json({
          topics: [
            topic({ impact_score: 4, financial_score: 2 }),
            topic({ id: 't2', topic_name: 'Water stewardship', impact_score: 1, financial_score: 1 }),
          ],
          iros: [],
          stakeholders: [],
        }),
      ),
    )
    renderPage()
    await userEvent.click(await screen.findByRole('tab', { name: 'Matrix' }))
    expect(screen.getByRole('img', { name: /Double materiality matrix with 2 topics/ })).toBeInTheDocument()
    const table = screen.getByRole('table')
    expect(within(table).getByText('Water stewardship')).toBeInTheDocument()
    expect(within(table).getAllByText('Not yet finalised')).toHaveLength(2)
  })
})
