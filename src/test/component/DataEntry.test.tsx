/**
 * /data/entry/:questionId — loading, not found, error + retry, setup guard,
 * and the contributor flow: the question's header (status, entity, due) and
 * the shared value entry with the e2e-relied controls (decimal input, file
 * input, "Submit for review").
 */
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { http, HttpResponse, delay } from 'msw'
import { vi } from 'vitest'
import { server } from '../server'
import { TestProviders } from '../providers'
import { setToken } from '../../lib/session'
import DataEntry from '../../features/data-entry/DataEntry'

beforeAll(() => {
  Object.defineProperty(Element.prototype, 'scrollIntoView', { value: vi.fn(), writable: true, configurable: true })
})

function signIn() {
  setToken('test-token')
  localStorage.setItem(
    'aeiforo_auth_user',
    JSON.stringify({
      id: 'u1',
      email: 'maya@example.com',
      name: 'Maya',
      role: 'FM',
      tenantId: 'o1',
      roles: ['data_contributor'],
      roleNames: ['Data contributor'],
      permissions: ['data.enter', 'data.upload'],
      primaryRole: 'data_contributor',
      homeRoute: '/',
      isPlatformOperator: false,
    }),
  )
}

const assignment = (over: Record<string, unknown> = {}) => ({
  id: 'as-1',
  framework_id: 'gri',
  question_id: 'qi-1',
  gri_code: 'E1-6',
  line_item: 'Gross Scope 1 GHG emissions',
  unit: 'tCO2e',
  entity_id: 'e1',
  assignee_email: 'maya@example.com',
  assignee_name: 'Maya',
  assignee_user_id: 'u1',
  entry_modes: ['Manual'],
  used_mode: null,
  due_date: '2020-05-18',
  status: 'rejected',
  value: 41000,
  comment: 'Use the metered figure',
  evidence_ids: [],
  response_type: 'numeric',
  narrative_body: null,
  period_id: null,
  disclosure_position: null,
  assigned_by: 'so@example.com',
  assigned_at: '2026-01-01T00:00:00Z',
  last_updated: '2026-06-01T00:00:00Z',
  is_overdue: true,
  formula: null,
  row_version: 3,
  can_edit: true,
  can_review: false,
  can_approve: false,
  ...over,
})

function mockOrg(mine: unknown[] = [assignment()]) {
  server.use(
    http.get('/api/org', ({ request }) => {
      const view = new URL(request.url).searchParams.get('view')
      if (view === 'my-assignments') return HttpResponse.json(mine)
      if (view === 'entities')
        return HttpResponse.json([{ id: 'e1', name: 'Rayong Aromatics Complex', type: 'site', parent_id: null }])
      return HttpResponse.json([])
    }),
  )
}

function Search() {
  return <span data-testid="search">{useLocation().search}</span>
}

function renderPage(path = '/data/entry/qi-1?assignment=as-1') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <TestProviders>
        <Routes>
          <Route
            path="/data/entry/:questionId"
            element={
              <>
                <DataEntry />
                <Search />
              </>
            }
          />
          <Route path="/my-tasks" element={<h1>My tasks page</h1>} />
        </Routes>
      </TestProviders>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  signIn()
})
afterEach(() => {
  localStorage.clear()
})

describe('Data entry page', () => {
  it('loads the question with its status, entity and due date, and the entry form', async () => {
    mockOrg()
    server.use(
      http.get('/api/workflow', async ({ request }) => {
        const view = new URL(request.url).searchParams.get('view')
        if (view === 'tree') {
          await delay(30)
          return HttpResponse.json([
            {
              id: 'qi-1',
              section: 'Climate Change',
              subsection: 'E1-6 Gross GHG Emissions',
              gri_code: 'E1-6',
              line_item: 'Gross Scope 1 GHG emissions',
              unit: 'tCO2e',
              scope_split: 'scope_1',
              default_workflow_role: 'FM',
              entry_mode_default: 'Manual',
              target_fy2026: null,
              footnote_refs: [],
              reporting_scope: 'group',
            },
          ])
        }
        return HttpResponse.json([])
      }),
    )
    renderPage()
    expect(await screen.findByRole('heading', { level: 1, name: 'Gross Scope 1 GHG emissions' })).toBeInTheDocument()
    expect(screen.getAllByText('Sent back').length).toBeGreaterThan(0)
    expect(screen.getByText('Rayong Aromatics Complex')).toBeInTheDocument()
    expect(screen.getByText(/overdue/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'My tasks' })).toHaveAttribute('href', '/my-tasks')
    // The shared entry surface with the controls the end-to-end suite drives.
    expect(await screen.findByTestId('return-note')).toHaveTextContent('Use the metered figure')
    expect(document.querySelector('input[inputmode="decimal"]')).not.toBeNull()
    expect(document.querySelector('input[type="file"]')).not.toBeNull()
    expect(screen.getAllByRole('button', { name: /Submit for review/ }).length).toBeGreaterThan(0)
  })

  it('offers calculator mode for GRI 305-1 and computes the value in the item unit', async () => {
    mockOrg([
      assignment({
        gri_code: '305-1',
        line_item: 'Total direct (Scope 1) GHG emissions',
        entry_modes: ['Manual', 'Calculator'],
        status: 'in_progress',
        comment: null,
        value: null,
      }),
    ])
    server.use(
      http.get('/api/workflow', ({ request }) => {
        const view = new URL(request.url).searchParams.get('view')
        if (view === 'tree') {
          return HttpResponse.json([
            {
              id: 'qi-1',
              section: 'GRI 305: Emissions 2016',
              subsection: '305-1 Direct (Scope 1) GHG emissions',
              gri_code: '305-1',
              line_item: 'Total direct (Scope 1) GHG emissions',
              unit: 'tCO2e',
              scope_split: null,
              default_workflow_role: 'FM',
              entry_mode_default: 'Calculator',
              target_fy2026: null,
              footnote_refs: [],
              reporting_scope: 'group',
            },
          ])
        }
        return HttpResponse.json([])
      }),
    )
    renderPage()
    await screen.findByRole('heading', { level: 1, name: 'Total direct (Scope 1) GHG emissions' })
    const modes = await screen.findByRole('radiogroup', { name: 'How to enter this value' })
    const calculator = within(modes).getByRole('radio', { name: 'Calculator' })
    // The catalogue's default for this item is the calculator.
    expect(calculator).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByText('Scope 1 — Fuel combustion')).toBeInTheDocument()
    await userEvent.selectOptions(screen.getByRole('combobox', { name: /Fuel type/ }), 'natural-gas')
    await userEvent.type(screen.getByRole('textbox', { name: /Activity data/ }), '1')
    // 1 TJ × 56 100 kgCO2e/TJ = 56.1 tCO2e
    expect(await screen.findByText(/^56\.1/)).toBeInTheDocument()
  })

  it('pins the assignment it opened in the URL', async () => {
    mockOrg()
    renderPage('/data/entry/qi-1')
    await screen.findByRole('heading', { level: 1, name: 'Gross Scope 1 GHG emissions' })
    await waitFor(() => {
      expect(screen.getByTestId('search')).toHaveTextContent('?assignment=as-1')
    })
  })

  it('shows "not found" for an unknown question, with a way back to My tasks', async () => {
    mockOrg([])
    renderPage('/data/entry/nope')
    expect(await screen.findByText('Question not found')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'My tasks' }))
    expect(await screen.findByRole('heading', { name: 'My tasks page' })).toBeInTheDocument()
  })

  it('shows an error when the questionnaire cannot be read, and retries', async () => {
    mockOrg()
    let fail = true
    server.use(
      http.get('/api/workflow', ({ request }) => {
        const view = new URL(request.url).searchParams.get('view')
        if (view === 'tree' && fail) return HttpResponse.json({ error: 'down', code: 'server_error' }, { status: 503 })
        if (view === 'tree')
          return HttpResponse.json([
            {
              id: 'qi-1',
              section: 'Climate Change',
              subsection: 'E1-6',
              gri_code: 'E1-6',
              line_item: 'Gross Scope 1 GHG emissions',
              unit: 'tCO2e',
              scope_split: null,
              default_workflow_role: 'FM',
              entry_mode_default: 'Manual',
              target_fy2026: null,
              footnote_refs: [],
              reporting_scope: 'group',
            },
          ])
        return HttpResponse.json([])
      }),
    )
    renderPage()
    expect(await screen.findByText('Unable to load data entry', {}, { timeout: 8000 })).toBeInTheDocument()
    fail = false
    await userEvent.click(screen.getByRole('button', { name: /try again|retry/i }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Gross Scope 1 GHG emissions' })).toBeInTheDocument()
  }, 15000)

  it('points to setup when the organisation has no questionnaire yet', async () => {
    mockOrg([])
    server.use(http.get('/api/workflow', () => HttpResponse.json([])))
    renderPage('/data/entry/qi-1')
    expect(await screen.findByRole('status')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument()
  })
})
