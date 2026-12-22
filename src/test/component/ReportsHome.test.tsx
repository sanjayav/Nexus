/**
 * /reports (src/features/reports/ReportsHome): the publish centre with a lead
 * report and its next step, the empty state that opens the create sheet, and
 * a recoverable load failure — against mocked /api/reports and /api/org.
 */
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { server } from '../server'
import { TestProviders } from '../providers'
import ReportsHome from '../../features/reports/ReportsHome'
import type { ReportList, ReportSummary } from '../../features/reports/api'

const SUMMARY: ReportSummary = {
  id: 'r1',
  title: '2026 Sustainability Report',
  state: 'drafting',
  periodId: 'p1',
  frameworkId: 'gri',
  language: 'en',
  year: 2026,
  ownerId: 'u1',
  ownerName: 'Test Admin',
  updatedAt: '2026-11-02T09:00:00Z',
  nextDue: '2026-12-15',
  sections: { total: 10, final: 4, inReview: 2, mine: 3, stale: 0 },
  currentVersion: null,
  isSignatory: false,
  awaitingMySignature: false,
}

const OUTLINE: ReportList['outline'] = [
  {
    key: 'about',
    number: '1',
    chapter: { en: '1. About this report', zh: '1. 关于本报告' },
    title: { en: 'About this report', zh: '关于本报告' },
    mandatory: true,
  },
  {
    key: 'climate',
    number: '2',
    chapter: { en: '2. Climate', zh: '2. 气候' },
    title: { en: 'Climate', zh: '气候' },
    mandatory: false,
  },
]

function list(reports: ReportSummary[], periods: ReportList['periods']): ReportList {
  return { reports, periods, template: 'gri', outline: OUTLINE, can: { create: true } }
}

function mockHome(reply: ReportList | 'error') {
  server.use(
    http.get('/api/reports', ({ request }) => {
      const view = new URL(request.url).searchParams.get('view')
      if (view === 'list') {
        return reply === 'error'
          ? HttpResponse.json({ error: 'Database unavailable', code: 'server_error' }, { status: 500 })
          : HttpResponse.json(reply)
      }
      if (view === 'artifacts') return HttpResponse.json([])
      if (view === 'people') {
        return HttpResponse.json([
          {
            id: 'u1',
            name: 'Test Admin',
            email: 'admin@aeiforo.com',
            canAuthor: true,
            canReview: true,
            canOwn: true,
            canSign: true,
          },
        ])
      }
      return HttpResponse.json({ error: 'unexpected' }, { status: 404 })
    }),
    http.get('/api/org', ({ request }) => {
      const view = new URL(request.url).searchParams.get('view')
      if (view === 'periods')
        return HttpResponse.json([{ id: 'p1', year: 2026, label: '2026', status: 'open', framework_id: 'gri' }])
      if (view === 'assurance-requests') return HttpResponse.json([])
      return HttpResponse.json([])
    }),
  )
}

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={['/reports']}>
      <TestProviders>
        <ReportsHome />
      </TestProviders>
    </MemoryRouter>,
  )

describe('ReportsHome', () => {
  it('leads with the current report, its lifecycle and the next step', async () => {
    mockHome(
      list([SUMMARY], [{ id: 'p1', year: 2026, framework_id: 'gri', label: '2026', status: 'open', has_report: true }]),
    )
    renderPage()
    expect(screen.getByRole('heading', { level: 1, name: 'Publish centre' })).toBeInTheDocument()
    expect(await screen.findByRole('heading', { level: 2, name: '2026 Sustainability Report' })).toBeInTheDocument()
    expect(screen.getByText('3 sections are assigned to you. Pick up where you left off.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Continue writing/ })).toHaveAttribute('href', '/reports/r1')
    expect(screen.getByRole('list', { name: 'Report lifecycle' })).toBeInTheDocument()
    // Every period already has a report, so creating another is explained, not offered.
    expect(screen.getByRole('button', { name: 'Create report' })).toBeDisabled()
    expect(await screen.findByText('Published files')).toBeInTheDocument()
  })

  it('shows the empty state and opens the create sheet from it', async () => {
    const user = userEvent.setup()
    mockHome(
      list([], [{ id: 'p1', year: 2026, framework_id: 'gri', label: '2026', status: 'open', has_report: false }]),
    )
    renderPage()
    expect(await screen.findByText('No reports yet')).toBeInTheDocument()
    const ctas = screen.getAllByRole('button', { name: 'Create report' })
    await user.click(ctas[ctas.length - 1])
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('About this report')).toBeInTheDocument()
  })

  it('names the failure and retries', async () => {
    const user = userEvent.setup()
    mockHome('error')
    renderPage()
    expect(await screen.findByText('Reports could not be loaded')).toBeInTheDocument()
    mockHome(list([SUMMARY], []))
    await user.click(screen.getByRole('button', { name: /try again|retry/i }))
    expect(await screen.findByRole('heading', { level: 2, name: '2026 Sustainability Report' })).toBeInTheDocument()
  })
})
