/**
 * /data/anomalies — loading, empty, error + retry, and triage (single and
 * bulk status changes over the per-key API, dismiss with a reason).
 */
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { http, HttpResponse, delay } from 'msw'
import { server } from '../server'
import { TestProviders } from '../providers'
import { setToken } from '../../lib/session'
import { notify } from '../../ui'
import AnomalyDetection from '../../features/analytics/anomalies/AnomaliesPage'

function signIn() {
  setToken('test-token')
  localStorage.setItem(
    'aeiforo_auth_user',
    JSON.stringify({
      id: 'u1',
      email: 'so@example.com',
      name: 'Officer',
      role: 'SO',
      tenantId: 'o1',
      roles: ['group_sustainability_officer'],
      roleNames: ['Group sustainability officer'],
      permissions: ['analytics.view', 'workflow.approve'],
      primaryRole: 'group_sustainability_officer',
      homeRoute: '/',
      isPlatformOperator: false,
    }),
  )
}

const finding = (id: string, severity: 'critical' | 'warn' | 'info', headline: string) => ({
  id,
  assignment_id: id,
  entity_id: 'e1',
  entity_name: 'Plant A',
  gri_code: '305-1',
  line_item: 'Scope 1 emissions',
  anomaly_type: 'yoy_spike',
  severity,
  headline,
  detail: '',
  current: 200,
  prior: 100,
  prior_year: 2025,
  delta_pct: 100,
  z_score: null,
  status: 'approved',
  due_date: null,
  last_updated: null,
})

const scan = (anomalies: ReturnType<typeof finding>[]) => ({
  anomalies,
  total: anomalies.length,
  summary: {
    total: anomalies.length,
    critical: anomalies.filter((a) => a.severity === 'critical').length,
    warn: anomalies.filter((a) => a.severity === 'warn').length,
    info: anomalies.filter((a) => a.severity === 'info').length,
    suppressed_total: 0,
    by_type: { yoy_spike: anomalies.length },
  },
})

function mock(scanHandler: () => Response | Promise<Response>, onPost?: (b: Record<string, unknown>) => Response) {
  server.use(
    http.get('/api/org', ({ request }) => {
      const view = new URL(request.url).searchParams.get('view')
      if (view === 'anomaly-scan') return scanHandler()
      return HttpResponse.json([])
    }),
    http.post('/api/org', async ({ request }) => {
      const body = (await request.json()) as Record<string, unknown>
      return onPost ? onPost(body) : HttpResponse.json({ ok: true })
    }),
    http.get('/api/ai/narrate-anomaly', () => HttpResponse.json({ anomalies: [] })),
    http.get('/api/org-settings', () => HttpResponse.json({ settings: { market: 'global' }, ai: { enabled: true } })),
  )
}

function renderPage() {
  return render(
    <MemoryRouter>
      <TestProviders>
        <AnomalyDetection />
      </TestProviders>
    </MemoryRouter>,
  )
}

// Interaction-heavy flows; keep headroom when the suite runs in parallel on a busy machine.
vi.setConfig({ testTimeout: 20_000 })

beforeEach(signIn)
afterEach(() => {
  localStorage.clear()
  vi.restoreAllMocks()
})

describe('Anomalies page', () => {
  it('shows a loading state, then the all-clear', async () => {
    mock(async () => {
      await delay(50)
      return HttpResponse.json(scan([]))
    })
    renderPage()
    expect(screen.getAllByRole('status').some((el) => el.getAttribute('aria-busy') === 'true')).toBe(true)
    expect(await screen.findByTestId('anomaly-lead')).toHaveTextContent(/Nothing is flagged in this scope/)
    expect(screen.getByText('Nothing to triage')).toBeInTheDocument()
  })

  it('explains a failed scan and recovers on retry', async () => {
    let calls = 0
    mock(() => {
      calls += 1
      return calls === 1
        ? HttpResponse.json({ error: 'scan failed' }, { status: 500 })
        : HttpResponse.json(scan([finding('a1', 'critical', 'Scope 1 doubled')]))
    })
    renderPage()
    expect(await screen.findByText("Couldn't run the anomaly scan")).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /retry|try again/i }))
    expect(await screen.findByTestId('anomaly-lead')).toHaveTextContent(
      '1 flag across 1 entities; 1 still open, 1 of them critical.',
    )
  })

  it('triages one row, then bulk-resolves the rest with one request per anomaly', async () => {
    const posts: Array<Record<string, unknown>> = []
    mock(
      () =>
        HttpResponse.json(
          scan([
            finding('a1', 'critical', 'Scope 1 doubled'),
            finding('a2', 'warn', 'Water up 40%'),
            finding('a3', 'info', 'Late filing'),
          ]),
        ),
      (body) => {
        posts.push(body)
        return body.anomaly_key === 'a3|yoy_spike'
          ? HttpResponse.json({ error: 'locked' }, { status: 409 })
          : HttpResponse.json({ ok: true })
      },
    )
    const success = vi.spyOn(notify, 'success')
    const error = vi.spyOn(notify, 'error')
    renderPage()

    const queue = await screen.findByRole('list', { name: 'Investigation queue' })
    const rows = within(queue).getAllByRole('listitem')
    expect(rows.map((r) => r.getAttribute('aria-label'))).toEqual(['Scope 1 doubled', 'Water up 40%', 'Late filing'])

    // One visible action per row (the next step); the other two are in its overflow menu.
    expect(within(rows[0]).getByRole('button', { name: /Investigate/ })).toBeInTheDocument()
    expect(within(rows[0]).queryByRole('button', { name: /Resolve|Dismiss/ })).toBeNull()
    expect(within(rows[0]).getByRole('button', { name: 'More actions for “Scope 1 doubled”' })).toBeInTheDocument()
    await userEvent.click(within(rows[0]).getByRole('button', { name: /Investigate/ }))
    await waitFor(() =>
      expect(success).toHaveBeenCalledWith(
        'Marked as investigating',
        expect.objectContaining({ undo: expect.any(Function) }),
      ),
    )
    expect(posts[0]).toMatchObject({
      action: 'update-anomaly-status',
      anomaly_key: 'a1|yoy_spike',
      status: 'investigating',
    })

    // keyboard: focus the first row, move down, select with X
    rows[0].focus()
    await userEvent.keyboard('{ArrowDown}x{ArrowDown}x')
    expect(within(queue).getAllByRole('checkbox', { checked: true })).toHaveLength(2)
    const bulkBar = screen.getByRole('group', { name: 'Bulk actions' })
    expect(within(bulkBar).getByText('2 selected')).toBeInTheDocument()
    await userEvent.click(within(bulkBar).getByRole('button', { name: /Resolve/ }))

    await waitFor(() => expect(error).toHaveBeenCalledWith('1 of 2 updated; 1 failed', expect.anything()))
    expect(posts.filter((p) => p.status === 'resolved').map((p) => p.anomaly_key)).toEqual([
      'a2|yoy_spike',
      'a3|yoy_spike',
    ])
    expect(within(rows[1]).getByText('Resolved')).toBeInTheDocument()
    expect(within(rows[2]).getByText('Open')).toBeInTheDocument()
  })

  it('requires a reason of ten characters to dismiss', async () => {
    const posts: Array<Record<string, unknown>> = []
    mock(
      () => HttpResponse.json(scan([finding('a1', 'warn', 'Water up 40%')])),
      (b) => {
        posts.push(b)
        return HttpResponse.json({ ok: true })
      },
    )
    renderPage()
    const queue = await screen.findByRole('list', { name: 'Investigation queue' })
    await userEvent.click(within(queue).getByRole('button', { name: 'More actions for “Water up 40%”' }))
    const menu = await screen.findByRole('menu', { name: 'More actions for “Water up 40%”' })
    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((m) => m.textContent),
    ).toEqual(['Resolve', 'Dismiss'])
    await userEvent.click(within(menu).getByRole('menuitem', { name: /Dismiss/ }))
    const dialog = await screen.findByRole('dialog', { name: 'Dismiss anomaly' })
    const confirm = within(dialog).getByRole('button', { name: 'Dismiss with reason' })
    await userEvent.type(within(dialog).getByRole('textbox'), 'too short')
    expect(confirm).toBeDisabled()
    await userEvent.type(within(dialog).getByRole('textbox'), ' — acquisition in Q3')
    await userEvent.click(confirm)
    await waitFor(() => expect(posts[0]).toMatchObject({ status: 'dismissed', note: 'too short — acquisition in Q3' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Dismiss anomaly' })).not.toBeInTheDocument())
  })
})
