/**
 * The app shell (src/app/shell): six destinations decided by permissions,
 * the hub tab bar, the cycle spine, the simplified top bar (search or ask,
 * New, messages, account with language and theme), the assistant slot and
 * the palette's Ask row. The shell only reads: no request it makes writes.
 */
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { http, HttpResponse } from 'msw'
import { vi } from 'vitest'
import { server } from '../server'
import { TestProviders } from '../providers'
import { setToken } from '../../lib/session'
import { FrameworkProvider } from '../../lib/FrameworkProvider'
import { RouteTableProvider } from '../../lib/RouteTableProvider'
import { ThemeProvider } from '../../ui/theme'
import { SERVED_PATHS } from '../../app/routes'
import AppShell from '../../app/shell/AppShell'
import { useAssistant, type AssistantPanelProps } from '../../lib/assistantSlot'
import { SYSTEM_ROLES, type SystemRoleSlug } from '../../../shared/access'
import type { HomeResponse } from '../../../shared/home'

const HOME: HomeResponse = {
  persona: 'approver',
  generatedAt: '2026-07-02T08:00:00.000Z',
  locale: 'en',
  period: {
    id: 'p1',
    label: 'FY2026',
    year: 2026,
    frameworkId: 'gri',
    status: 'active',
    submissionDeadline: '2026-12-31',
    daysLeft: 182,
  },
  deadlines: [],
  unreadNotifications: 2,
  mine: {
    counts: { open: 3, returned: 0, overdue: 0, dueThisWeek: 1, awaitingReview: 0, approved: 0, total: 3 },
    items: [],
  },
  review: { stage: 'review', count: 4, excludedOwn: 0, ageBuckets: { under2d: 4, d2to7: 0, over7d: 0 }, items: [] },
  approval: { stage: 'approval', count: 2, excludedOwn: 0, ageBuckets: { under2d: 2, d2to7: 0, over7d: 0 }, items: [] },
  summary: {
    year: 2026,
    assignments: { total: 60, approved: 30, inReview: 12, open: 18, overdue: 1 },
    report: null,
    lastPublished: null,
  },
}

let writes: string[] = []

function signInAs(slug: SystemRoleSlug) {
  const user = {
    id: 'u1',
    email: `${slug}@example.com`,
    name: 'Jane Mitchell',
    role: 'SO',
    tenantId: 'o1',
    orgId: 'o1',
    roles: [slug],
    primaryRole: slug,
    permissions: [...SYSTEM_ROLES[slug].permissions],
  }
  setToken('test-token')
  localStorage.setItem('aeiforo_auth_user', JSON.stringify(user))
  // The product tour is not part of these tests.
  localStorage.setItem('aeiforo_tour_completed_u1', '1')
  server.use(
    http.get('/api/auth/me', () => HttpResponse.json(user)),
    http.get('/api/dashboard/home', () => HttpResponse.json(HOME)),
    http.get('/api/org', ({ request }) => {
      const view = new URL(request.url).searchParams.get('view')
      if (view === 'enabled-frameworks') return HttpResponse.json([{ framework_id: 'gri' }])
      if (view === 'tenant-brand') return HttpResponse.json({})
      return HttpResponse.json([])
    }),
    http.get('/api/ai/anomaly-scan', () => HttpResponse.json({ anomalies: [], summary: { critical: 0 } })),
  )
}

function StubPanel({ prompt, onClose }: AssistantPanelProps) {
  return (
    <div>
      <p data-testid="stub-prompt">{prompt ? `${prompt.scope}:${prompt.text}:${prompt.nonce}` : 'no prompt'}</p>
      <button type="button" onClick={onClose}>
        Close assistant
      </button>
    </div>
  )
}

function Where() {
  const { pathname } = useLocation()
  const assistant = useAssistant()
  return (
    <div>
      <h1>page {pathname}</h1>
      <button type="button" onClick={() => assistant.ask('How are we doing?', 'all')}>
        Ask from the page
      </button>
    </div>
  )
}

function renderShell(at: string, panel: Parameters<typeof AppShell>[0]['assistantPanel'] = null) {
  return render(
    <MemoryRouter initialEntries={[at]}>
      <TestProviders>
        <ThemeProvider>
          <FrameworkProvider>
            <RouteTableProvider paths={SERVED_PATHS}>
              <AppShell assistantPanel={panel}>
                <Routes>
                  <Route path="*" element={<Where />} />
                </Routes>
              </AppShell>
            </RouteTableProvider>
          </FrameworkProvider>
        </ThemeProvider>
      </TestProviders>
    </MemoryRouter>,
  )
}

/** The cycle's destinations in the sidebar (the beta entry under them is asserted on its own). */
const sidebarLinks = () =>
  within(screen.getByRole('navigation', { name: 'Navigation menu' }))
    .getAllByRole('link')
    .filter((a) => a.getAttribute('data-nav') !== 'future')
    .map((a) => a.textContent.replace(/\d+$/, ''))

// jsdom has no layout: the palette keeps its highlighted row in view with scrollIntoView.
beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn()
})

beforeEach(() => {
  writes = []
  server.events.removeAllListeners()
  server.events.on('request:start', ({ request }) => {
    if (request.method !== 'GET') writes.push(`${request.method} ${new URL(request.url).pathname}`)
  })
})

describe('sidebar', () => {
  it('shows an administrator the six destinations, Settings behind the gear and one credit line', async () => {
    signInAs('platform_admin')
    renderShell('/')
    await waitFor(() => expect(sidebarLinks()).toEqual(['Home', 'Plan', 'Collect', 'Review', 'Report', 'Insights']))
    const aside = screen.getByRole('complementary')
    expect(within(aside).getByRole('link', { name: 'Settings' })).toHaveAttribute('href', '/settings')
    expect(within(aside).getByText('Powered by Aeiforo · partnered with SmartESG')).toBeInTheDocument()
    expect(aside.querySelectorAll('img')).toHaveLength(0)
    expect(within(aside).getByRole('link', { name: /^Home/ })).toHaveAttribute('aria-current', 'page')
  })

  it('shows a contributor Home, Collect and Report, and no gear', async () => {
    signInAs('data_contributor')
    renderShell('/')
    await waitFor(() => expect(sidebarLinks()).toEqual(['Home', 'Collect', 'Report']))
    expect(screen.queryByRole('link', { name: 'Settings' })).toBeNull()
  })

  it.each(['platform_admin', 'data_contributor', 'auditor'] as const)(
    'shows %s Future Reporting under the destinations, marked Beta',
    async (slug) => {
      signInAs(slug)
      renderShell('/')
      const nav = screen.getByRole('navigation', { name: 'Navigation menu' })
      const link = await within(nav).findByRole('link', { name: /Future Reporting/ })
      expect(link).toHaveAttribute('href', '/future')
      expect(link).toHaveAttribute('data-nav', 'future')
      expect(within(link).getByText('Beta')).toBeInTheDocument()
      expect(within(nav).getAllByRole('link').at(-1)).toBe(link)
    },
  )

  it('marks Future Reporting as the current page and offers it in the palette', async () => {
    signInAs('data_contributor')
    renderShell('/future')
    expect(await screen.findByText('page /future')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Future Reporting/ })).toHaveAttribute('aria-current', 'page')
    await userEvent.keyboard('{Control>}k{/Control}')
    const palette = screen.getByRole('dialog', { name: 'Command palette' })
    await userEvent.type(within(palette).getByRole('textbox'), 'Guided preview')
    expect(within(palette).getAllByText('Guided preview').length).toBeGreaterThan(0)
    expect(within(palette).getAllByText('Future Reporting').length).toBeGreaterThan(0)
  })

  it('counts what waits in a destination from the home payload', async () => {
    signInAs('group_sustainability_officer')
    renderShell('/')
    const nav = screen.getByRole('navigation', { name: 'Navigation menu' })
    // 4 to review + 2 to approve; 3 open tasks of my own.
    await waitFor(() => expect(within(nav).getByRole('link', { name: /Review/ })).toHaveTextContent('Review6'))
    expect(within(nav).getByRole('link', { name: /Collect/ })).toHaveTextContent('Collect3')
  })

  it('names the open reporting period and the framework', async () => {
    signInAs('platform_admin')
    renderShell('/')
    const switcher = await screen.findByRole('button', { name: 'Reporting period and framework' })
    await waitFor(() => expect(switcher).toHaveTextContent('FY2026 · GRI'))
  })
})

describe('hub tab bar', () => {
  it('lists the destination’s tabs and the queue segments with their counts', async () => {
    signInAs('group_sustainability_officer')
    renderShell('/workflow/approval')
    const tabs = await screen.findByRole('navigation', { name: 'Review pages' })
    expect(
      within(tabs)
        .getAllByRole('link')
        .map((a) => a.getAttribute('href')),
    ).toEqual(['/workflow/review', '/workflow', '/aggregator'])
    expect(within(tabs).getByRole('link', { name: /To do/ })).toHaveAttribute('aria-current', 'page')
    const segments = screen.getByRole('navigation', { name: 'To do views' })
    await waitFor(() => expect(within(segments).getByRole('link', { name: /To review/ })).toHaveTextContent('4'))
    const approve = within(segments).getByRole('link', { name: /To approve/ })
    expect(approve).toHaveAttribute('aria-current', 'page')
    expect(approve).toHaveTextContent('2')
    // Report sections and signatures are not this role's to decide.
    expect(within(segments).queryByRole('link', { name: /Signatures/ })).toBeNull()
  })

  it('steps aside on a full-surface editor and where there is nothing to switch to', async () => {
    signInAs('platform_admin')
    const { unmount } = renderShell('/disclosure-editor/gri')
    await screen.findByText('page /disclosure-editor/gri')
    expect(screen.queryByRole('navigation', { name: 'Report pages' })).toBeNull()
    unmount()
    renderShell('/reports/library')
    expect(await screen.findByRole('navigation', { name: 'Report pages' })).toBeInTheDocument()
  })

  it('names the page in the breadcrumb by destination and tab', async () => {
    signInAs('platform_admin')
    renderShell('/admin/gwp')
    const crumb = await screen.findByRole('navigation', { name: 'Breadcrumb' })
    expect(crumb).toHaveTextContent('Settings')
    expect(crumb).toHaveTextContent('GWP values')
  })
})

describe('top bar', () => {
  it('holds search-or-ask, New, messages and the account menu, and nothing else', async () => {
    signInAs('platform_admin')
    renderShell('/')
    const bar = screen.getByRole('banner')
    expect(within(bar).getByRole('button', { name: 'Search or ask' })).toBeInTheDocument()
    expect(within(bar).getByRole('button', { name: 'Create new' })).toBeInTheDocument()
    expect(await within(bar).findByRole('button', { name: /Notifications/ })).toBeInTheDocument()
    expect(within(bar).getByRole('button', { name: 'Account menu' })).toBeInTheDocument()
    // Theme and language are not in the bar itself.
    expect(within(bar).queryByRole('group', { name: 'Color theme' })).toBeNull()
    expect(within(bar).queryByRole('button', { name: /Language/ })).toBeNull()
    expect(within(bar).queryByRole('button', { name: 'AI assistant' })).toBeNull()
  })

  it('keeps language and theme in the account menu', async () => {
    signInAs('platform_admin')
    renderShell('/')
    await userEvent.click(within(screen.getByRole('banner')).getByRole('button', { name: 'Account menu' }))
    const menu = screen.getByRole('menu', { name: 'Account menu' })
    expect(within(menu).getByRole('menuitem', { name: 'English' })).toBeInTheDocument()
    expect(within(menu).getByRole('menuitem', { name: '简体中文' })).toBeInTheDocument()
    expect(within(menu).getByRole('group', { name: 'Color theme' })).toBeInTheDocument()
    expect(within(menu).getByRole('button', { name: 'Switch to Dark theme' })).toBeInTheDocument()
    expect(within(menu).getByRole('menuitem', { name: 'Sign out' })).toBeInTheDocument()
  })

  it('offers New only what the session may create', async () => {
    signInAs('data_contributor')
    renderShell('/')
    await userEvent.click(within(screen.getByRole('banner')).getByRole('button', { name: 'Create new' }))
    const menu = screen.getByRole('menu', { name: 'Create new' })
    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((m) => m.textContent),
    ).toEqual(['New valueOpen the disclosure editor', 'New evidenceUpload a supporting file'])
  })

  it('carries the cycle spine for the open period, marking the stage the cycle is in', async () => {
    signInAs('group_sustainability_officer')
    renderShell('/')
    // 18 of 60 items still open: the cycle is in Collect (stage 2 of 6).
    const spine = await screen.findByRole('button', { name: 'Reporting cycle, FY2026 · Collect 2/6' })
    expect(spine).toHaveTextContent('Collect2/6')
    await userEvent.click(spine)
    const stages = within(screen.getByRole('menu', { name: 'Reporting cycle, FY2026' })).getAllByRole('menuitem')
    expect(stages.map((s) => s.textContent)).toEqual([
      'PlanDone',
      'Collect42 of 60',
      'ReviewNot startedYour turn',
      'WriteNot started',
      'SignNot started',
      'PublishNot started',
    ])
  })
})

describe('assistant slot', () => {
  it('opens a 380px column from the top-bar toggle and closes from the panel', async () => {
    signInAs('platform_admin')
    renderShell('/', StubPanel)
    const toggle = screen.getByRole('button', { name: 'AI assistant' })
    expect(toggle).toHaveAttribute('aria-pressed', 'false')
    expect(screen.queryByRole('complementary', { name: 'AI assistant' })).toBeNull()
    await userEvent.click(toggle)
    const column = screen.getByRole('complementary', { name: 'AI assistant' })
    expect(column).toHaveStyle({ width: '380px' })
    expect(within(column).getByTestId('stub-prompt')).toHaveTextContent('no prompt')
    expect(toggle).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(within(column).getByRole('button', { name: 'Close assistant' }))
    expect(screen.queryByRole('complementary', { name: 'AI assistant' })).toBeNull()
  })

  it('lets a page hand the panel a question through useAssistant()', async () => {
    signInAs('platform_admin')
    renderShell('/', StubPanel)
    await userEvent.click(screen.getByRole('button', { name: 'Ask from the page' }))
    expect(screen.getByTestId('stub-prompt')).toHaveTextContent('all:How are we doing?:1')
    await userEvent.click(screen.getByRole('button', { name: 'Ask from the page' }))
    expect(screen.getByTestId('stub-prompt')).toHaveTextContent('all:How are we doing?:2')
  })
})

describe('command palette', () => {
  it('lists the session’s own navigation, not a second catalogue', async () => {
    signInAs('data_contributor')
    renderShell('/')
    await userEvent.click(screen.getByRole('button', { name: 'Search or ask' }))
    const palette = screen.getByRole('dialog', { name: 'Command palette' })
    expect(within(palette).getByRole('button', { name: /My tasks/ })).toBeInTheDocument()
    expect(within(palette).queryByRole('button', { name: /Users and roles/ })).toBeNull()
    expect(within(palette).queryByRole('button', { name: /To review/ })).toBeNull()
    // No assistant mounted: no Ask row.
    expect(palette.querySelector('[data-command="ask"]')).toBeNull()
  })

  it('hands a typed question and its scope to the assistant', async () => {
    signInAs('platform_admin')
    renderShell('/reports/r-1', StubPanel)
    await userEvent.click(screen.getByRole('button', { name: 'Search or ask' }))
    const palette = screen.getByRole('dialog', { name: 'Command palette' })
    await userEvent.type(within(palette).getByRole('textbox'), 'why did scope 2 rise')
    const scopes = within(palette).getByRole('radiogroup', { name: 'Ask about' })
    expect(
      within(scopes)
        .getAllByRole('radio')
        .map((r) => r.textContent),
    ).toEqual(['This page', 'This report', 'All data'])
    await userEvent.click(within(scopes).getByRole('radio', { name: 'This report' }))
    // Nothing else matches, so the Ask row is the highlighted one: Enter asks.
    await userEvent.keyboard('{Enter}')
    expect(screen.queryByRole('dialog', { name: 'Command palette' })).toBeNull()
    expect(screen.getByTestId('stub-prompt')).toHaveTextContent('report:why did scope 2 rise:1')
  })

  it('goes to a page and keeps the hub it was chosen from', async () => {
    signInAs('platform_admin')
    renderShell('/')
    await userEvent.keyboard('{Control>}k{/Control}')
    const palette = screen.getByRole('dialog', { name: 'Command palette' })
    await userEvent.type(within(palette).getByRole('textbox'), 'GWP')
    await userEvent.keyboard('{Enter}')
    expect(await screen.findByText('page /admin/gwp')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Settings' })).toHaveAttribute('aria-current', 'page')
  })
})

describe('read-only', () => {
  it('renders every hub without a single write request', async () => {
    signInAs('platform_admin')
    for (const path of ['/', '/setup', '/my-tasks', '/workflow/review', '/reports', '/analytics', '/settings']) {
      const { unmount } = renderShell(path, StubPanel)
      await screen.findByText(`page ${path}`)
      await waitFor(() => expect(sidebarLinks()).toHaveLength(6))
      unmount()
    }
    expect(writes).toEqual([])
  })
})
