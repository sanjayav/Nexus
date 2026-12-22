/**
 * /reports/:reportId (src/features/reports/ReportBuilder): the three-zone
 * builder — outline, document canvas and context panel — moving between
 * sections, submitting a section for review, the sign-off panel's
 * read-through step, a frozen candidate, and a load failure. Mocked
 * /api/reports; no Liveblocks room (the test user has no tenant).
 */
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { server } from '../server'
import { TestProviders } from '../providers'
import ReportBuilder from '../../features/reports/ReportBuilder'
import type { ReportDetail, SectionDto } from '../../features/reports/api'

const HASH = 'a3f1c9d27e4b8a6f0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c9d0e1f2a3b'

function section(over: Partial<SectionDto> & Pick<SectionDto, 'id' | 'number' | 'title'>): SectionDto {
  return {
    key: over.id,
    chapter: `${over.number}. ${over.title}`,
    mandatory: true,
    ownerId: 'u1',
    ownerName: 'Test Admin',
    reviewerId: 'u2',
    reviewerName: 'Helen Ward',
    dueDate: '2026-12-15',
    status: 'drafting',
    stale: false,
    revision: 3,
    returnNote: null,
    submittedBy: null,
    finalisedByName: null,
    finalisedAt: null,
    body: { v: 1, blocks: [{ id: 'b1', type: 'p', runs: [{ t: 'text', text: `${over.title} body text.` }] }] },
    lock: null,
    citations: { total: 0, pending: 0, stale: 0 },
    can: { edit: true, submit: true, review: false, reopen: false, assign: true, accept: true },
    gates: { submit: { ok: true }, finalise: { ok: true } },
    ...over,
  }
}

function detail(over: Partial<ReportDetail> = {}): ReportDetail {
  return {
    report: {
      id: 'r1',
      title: '2026 Sustainability Report',
      state: 'drafting',
      language: 'en',
      template: 'gri',
      frameworkId: 'gri',
      periodId: 'p1',
      year: 2026,
      ownerId: 'u1',
      ownerName: 'Test Admin',
      signatories: [{ id: 'u2', name: 'Helen Ward' }],
      annualReportDate: null,
      revision: 4,
      createdAt: '2026-10-01T00:00:00Z',
      updatedAt: '2026-11-02T00:00:00Z',
    },
    me: { id: 'u1', canManage: true, canSeeDrafts: true, isSignatory: false, canPublish: true },
    sections: [
      section({ id: 's1', number: '1', title: 'About this report' }),
      section({ id: 's2', number: '2', title: 'Climate and energy', status: 'final' }),
    ],
    citations: [],
    versions: [],
    gates: {
      readingHash: HASH,
      requiredReaders: [{ id: 'u1', name: 'Test Admin', read: false }],
      iHaveRead: false,
      readThrough: { ok: false, failures: [{ gate: 'R1', detail: { sections: ['1'] } }] },
      freeze: { ok: false, failures: [{ gate: 'F1' }] },
      sign: null,
      lock: null,
      publish: null,
      hashIntact: null,
      today: '2026-11-03',
    },
    artifact: null,
    ...over,
  }
}

function mockReport(reply: ReportDetail | 'error') {
  const posts: Array<Record<string, unknown>> = []
  server.use(
    http.get('/api/reports', ({ request }) => {
      const view = new URL(request.url).searchParams.get('view')
      if (view === 'detail') {
        return reply === 'error'
          ? HttpResponse.json({ error: 'Report not found', code: 'not_found' }, { status: 404 })
          : HttpResponse.json(reply)
      }
      if (view === 'people') return HttpResponse.json([])
      if (view === 'sources') return HttpResponse.json([])
      return HttpResponse.json({ error: 'unexpected' }, { status: 404 })
    }),
    http.post('/api/reports', async ({ request }) => {
      posts.push((await request.json()) as Record<string, unknown>)
      return HttpResponse.json({ ok: true })
    }),
  )
  return posts
}

const renderPage = (path = '/reports/r1') =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <TestProviders>
        <Routes>
          <Route path="/reports/:reportId" element={<ReportBuilder />} />
        </Routes>
      </TestProviders>
    </MemoryRouter>,
  )

describe('ReportBuilder', () => {
  it('lays out the outline, the open section and its actions, and submits it for review', async () => {
    const user = userEvent.setup()
    const posts = mockReport(detail())
    renderPage()
    expect(await screen.findByRole('heading', { level: 1, name: '2026 Sustainability Report' })).toBeInTheDocument()
    expect(within(screen.getByTestId('report-state')).getByText('Drafting')).toBeInTheDocument()
    const outline = screen.getByRole('navigation', { name: 'Outline' })
    expect(within(outline).getByText('1/2 final')).toBeInTheDocument()
    expect(screen.getByTestId('section-title')).toHaveTextContent('About this report')
    expect(screen.getByText('About this report body text.')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Submit for review' }))
    await waitFor(() => expect(posts).toContainEqual({ action: 'submit-section', section_id: 's1' }))
  })

  it('moves to another section from the outline', async () => {
    const user = userEvent.setup()
    mockReport(detail())
    renderPage()
    const outline = await screen.findByRole('navigation', { name: 'Outline' })
    await user.click(within(outline).getByRole('button', { name: /^2/ }))
    expect(screen.getByTestId('section-title')).toHaveTextContent('Climate and energy')
  })

  it('shows the read-through step with its receipts and blockers in the sign-off panel', async () => {
    mockReport(detail())
    renderPage('/reports/r1?panel=signoff')
    expect(await screen.findByText('Read-through receipts')).toBeInTheDocument()
    expect(screen.getByText('0 of 1 read')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Read the full report/ })).toHaveAttribute('href', '/reports/r1/read')
    expect(screen.getByTestId('gate-blockers')).toBeInTheDocument()
  })

  it('seals a frozen candidate: hash, signature count and no section actions', async () => {
    mockReport(
      detail({
        report: { ...detail().report, state: 'pending_signoff' },
        sections: detail().sections.map((s) => ({
          ...s,
          status: 'final' as const,
          can: { ...s.can, edit: false, submit: false },
        })),
        versions: [
          {
            id: 'v1',
            label: 'v1.0-rc1',
            candidateLabel: 'v1.0-rc1',
            state: 'candidate',
            contentHash: HASH,
            frozenAt: '2026-11-03T10:00:00Z',
            frozenBy: 'u1',
            frozenByName: 'Test Admin',
            withdrawnAt: null,
            withdrawReason: null,
            board: null,
            lockedAt: null,
            publishedAt: null,
            signatures: [],
          },
        ],
        gates: {
          ...detail().gates,
          sign: { ok: true },
          lock: { ok: false, failures: [{ gate: 'L1' }] },
          hashIntact: true,
        },
      }),
    )
    renderPage('/reports/r1?panel=signoff')
    expect(await screen.findByRole('heading', { name: 'Version v1.0-rc1' })).toBeInTheDocument()
    expect(screen.getByText('0 of 1 signed')).toBeInTheDocument()
    expect(screen.getByTestId('content-hash')).toHaveTextContent(HASH)
    expect(screen.getByText('Frozen for sign-off · v1.0-rc1')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Submit for review' })).not.toBeInTheDocument()
  })

  it('names a load failure', async () => {
    mockReport('error')
    renderPage()
    expect(await screen.findByText('The report could not be loaded')).toBeInTheDocument()
  })
})
