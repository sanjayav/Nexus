/**
 * /work/calendar (src/features/tasks/WorkCalendar): the lead (next filing,
 * next task), the month grid handing a day to My Tasks (?day=), the filing
 * list's region filter, and the empty and error states — against mocked
 * /api/org and /api/regulatory-calendar.
 */
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { server } from '../server'
import { TestProviders } from '../providers'
import WorkCalendar from '../../features/tasks/WorkCalendar'
import { FrameworkContext, getFramework } from '../../lib/frameworks'
import type { RegulatoryCalendarItem } from '../../lib/api/regulatoryCalendar'

const GRI = getFramework('gri')!
const pad = (n: number) => String(n).padStart(2, '0')
const localIso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const TODAY = localIso(new Date())
const day = (n: number) => {
  const d = new Date()
  d.setDate(d.getDate() + n)
  return localIso(d)
}

function wire(over: Record<string, unknown>) {
  return {
    id: 'a1',
    framework_id: 'gri',
    question_id: 'q1',
    gri_code: '305-1',
    line_item: 'Direct (Scope 1) GHG emissions',
    line_item_zh: null,
    unit: 'tCO2e',
    entity_id: 'e1',
    assignee_email: 'maya@example.com',
    assignee_name: 'Maya',
    assignee_user_id: 'u1',
    entry_modes: ['Manual'],
    used_mode: null,
    due_date: TODAY,
    status: 'not_started',
    value: null,
    comment: null,
    evidence_ids: [],
    response_type: 'numeric',
    narrative_body: null,
    period_id: null,
    disclosure_position: null,
    assigned_by: 'admin',
    assigned_at: '2026-01-05T00:00:00Z',
    last_updated: '2026-01-05T00:00:00Z',
    formula: null,
    ...over,
  }
}

function filing(over: Partial<RegulatoryCalendarItem>): RegulatoryCalendarItem {
  return {
    id: 'f1',
    region: 'CN',
    framework_id: null,
    kind: 'mandatory',
    fiscal_year: 2026,
    title: 'SSE sustainability report',
    detail: 'Listed issuers publish with the annual report.',
    due_date: day(40),
    due_note: null,
    days_until: 40,
    status: 'upcoming',
    highlighted: true,
    source_url: null,
    ...over,
  }
}

const FILINGS = [
  filing({ id: 'cn', region: 'CN', title: 'SSE sustainability report', due_date: day(40), days_until: 40 }),
  filing({ id: 'hk', region: 'HK', title: 'HKEX ESG report', due_date: day(120), days_until: 120, highlighted: false }),
  filing({
    id: 'eu',
    region: 'EU',
    title: 'CSRD sustainability statement',
    due_date: null,
    days_until: null,
    status: 'no_fixed_date',
    due_note: 'Set by national transposition',
    highlighted: false,
  }),
]

function mock(mine: unknown[] | 'error', filings: RegulatoryCalendarItem[] | 'error' = FILINGS) {
  server.use(
    http.get('/api/org', ({ request }) => {
      if (new URL(request.url).searchParams.get('view') !== 'my-assignments') return undefined
      return mine === 'error' ? HttpResponse.json({ error: 'boom' }, { status: 500 }) : HttpResponse.json(mine)
    }),
    http.get('/api/regulatory-calendar', () =>
      filings === 'error'
        ? HttpResponse.json({ error: 'boom' }, { status: 500 })
        : HttpResponse.json({
            items: filings,
            today: TODAY,
            timezone: 'Asia/Shanghai',
            market: 'CN',
            fiscal_year_end: '12-31',
            enabled_frameworks: ['gri'],
            locale: 'en',
          }),
    ),
  )
}

function Probe() {
  const loc = useLocation()
  return <p data-testid="probe">{loc.pathname + loc.search}</p>
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/work/calendar']}>
      <TestProviders>
        <FrameworkContext.Provider value={{ active: GRI, setActive: () => {}, enabled: ['gri'], setEnabled: () => {} }}>
          <Routes>
            <Route path="/work/calendar" element={<WorkCalendar />} />
            <Route path="/my-tasks" element={<Probe />} />
          </Routes>
        </FrameworkContext.Provider>
      </TestProviders>
    </MemoryRouter>,
  )
}

describe('WorkCalendar', () => {
  it('leads with the next filing deadline and the next task, proximity in words', async () => {
    mock([wire({ id: 'late', gri_code: '303-3', line_item: 'Water withdrawal', due_date: day(-4) })])
    renderPage()
    const lead = await screen.findByRole('region', { name: 'Next deadlines' })
    expect(await within(lead).findByText('40 days left')).toBeInTheDocument()
    expect(within(lead).getByText('SSE sustainability report')).toBeInTheDocument()
    expect(await within(lead).findByText('4 days overdue')).toBeInTheDocument()
    expect(within(lead).getByText('Water withdrawal')).toBeInTheDocument()
  })

  it('opens My Tasks filtered to a day picked on the month grid', async () => {
    mock([wire({ id: 'a1' }), wire({ id: 'a2', gri_code: '302-1' })])
    renderPage()
    const cell = await screen.findByRole('button', { name: /, 2 tasks/ })
    expect(cell).toHaveAttribute('aria-current', 'date')
    await userEvent.click(cell)
    expect(await screen.findByTestId('probe')).toHaveTextContent(`/my-tasks?day=${TODAY}`)
  })

  it('filters filing deadlines by region and keeps undated ones in words', async () => {
    mock([])
    renderPage()
    const regions = await screen.findByRole('radiogroup', { name: 'Filter by region' })
    expect(screen.getByText('CSRD sustainability statement')).toBeInTheDocument()
    expect(screen.getByText('Set by national transposition')).toBeInTheDocument()
    await userEvent.click(within(regions).getByRole('radio', { name: 'Hong Kong' }))
    await waitFor(() => expect(screen.queryByText('CSRD sustainability statement')).not.toBeInTheDocument())
    expect(screen.getByText('HKEX ESG report')).toBeInTheDocument()
  })

  it('shows the empty state when there are no tasks and no applicable filings', async () => {
    mock([], [filing({ id: 'x', highlighted: false })])
    renderPage()
    expect(await screen.findByText('No tasks with deadlines')).toBeInTheDocument()
  })

  it('shows errors for each part that fails, with retry', async () => {
    mock('error', 'error')
    renderPage()
    expect(await screen.findByText("Couldn't load the regulatory calendar")).toBeInTheDocument()
    await waitFor(() =>
      expect(screen.getAllByRole('button', { name: /Retry|Try again/ }).length).toBeGreaterThanOrEqual(2),
    )
  })
})
