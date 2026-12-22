/**
 * /reports/:reportId/read (src/features/reports/ReportReader): the draft
 * read-through with its reading hash and receipt, a frozen version with its
 * recomputed content hash, and a load failure. Mocked /api/reports.
 */
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { server } from '../server'
import { TestProviders } from '../providers'
import ReportReader from '../../features/reports/ReportReader'
import type { ContentDto } from '../../features/reports/api'

const READING = 'b7e2d4c6a8f0e1d3c5b7a9f1e3d5c7b9a1f3e5d7c9b1a3f5e7d9c1b3a5f7e9d1'
const FROZEN = 'c4d5e6f708192a3b4c5d6e7f8091a2b3c4d5e6f708192a3b4c5d6e7f8091a2b3'

const CONTENT: ContentDto = {
  report: { id: 'r1', title: '2026 Sustainability Report', language: 'en' },
  organisation: { name: 'Aeiforo Demo Ltd', legalName: null },
  period: { year: 2026, startDate: '2026-01-01', endDate: '2026-12-31' },
  sections: [
    {
      id: 's1',
      number: '1',
      chapter: '1. About this report',
      title: 'About this report',
      owner: { name: 'Test Admin' },
      body: {
        v: 1,
        blocks: [
          {
            id: 'b1',
            type: 'p',
            runs: [
              { t: 'text', text: 'Scope 1 emissions were ' },
              { t: 'cite', id: 'c1' },
              { t: 'text', text: '.' },
            ],
          },
        ],
      },
    },
    {
      id: 's2',
      number: '2.1',
      chapter: '2. Environment',
      title: 'Climate and energy',
      owner: { name: 'Oliver Grant' },
      body: { v: 1, blocks: [{ id: 'b2', type: 'p', runs: [{ t: 'text', text: 'Energy use fell year on year.' }] }] },
    },
  ],
  citations: [
    {
      id: 'c1',
      sectionId: 's1',
      label: 'Scope 1 emissions',
      code: '305-1',
      value: '1250',
      unit: 'tCO2e',
      approvedAt: '2026-10-01T00:00:00Z',
      approvedBy: { name: 'Helen Ward' },
    },
  ],
}

function mockReader(opts: { iHaveRead?: boolean; fail?: boolean } = {}) {
  const posts: Array<Record<string, unknown>> = []
  let read = opts.iHaveRead === true
  server.use(
    http.get('/api/reports', ({ request }) => {
      const q = new URL(request.url).searchParams
      if (opts.fail) return HttpResponse.json({ error: 'Report not found', code: 'not_found' }, { status: 404 })
      if (q.get('view') === 'preview') return HttpResponse.json({ content: CONTENT, readingHash: READING })
      if (q.get('view') === 'version') {
        return HttpResponse.json({
          id: 'v1',
          label: 'v1.0-rc1',
          state: 'candidate',
          contentHash: FROZEN,
          recomputedHash: FROZEN,
          content: CONTENT,
        })
      }
      if (q.get('view') === 'detail') return HttpResponse.json({ gates: { iHaveRead: read } })
      return HttpResponse.json({ error: 'unexpected' }, { status: 404 })
    }),
    http.post('/api/reports', async ({ request }) => {
      const body = (await request.json()) as Record<string, unknown>
      posts.push(body)
      if (body.action === 'mark-read') read = true
      return HttpResponse.json({ ok: true })
    }),
  )
  return posts
}

const renderPage = (path = '/reports/r1/read') =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <TestProviders>
        <Routes>
          <Route path="/reports/:reportId/read" element={<ReportReader />} />
        </Routes>
      </TestProviders>
    </MemoryRouter>,
  )

describe('ReportReader', () => {
  it('reads the current draft and records a receipt bound to its reading hash', async () => {
    const user = userEvent.setup()
    const posts = mockReader()
    renderPage()
    expect(await screen.findByRole('heading', { level: 1, name: '2026 Sustainability Report' })).toBeInTheDocument()
    expect(screen.getByText('Current draft')).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Contents' })).toBeInTheDocument()
    expect(screen.getByText('Energy use fell year on year.')).toBeInTheDocument()
    expect(screen.getByTestId('reader-hash')).toHaveTextContent(READING.slice(0, 12))

    await user.click(screen.getByRole('button', { name: 'I have read the whole report' }))
    await waitFor(() => expect(posts).toContainEqual({ action: 'mark-read', id: 'r1', reading_hash: READING }))
    expect(await screen.findByRole('button', { name: /Read-through recorded/ })).toBeDisabled()
  })

  it('shows a frozen version with its recomputed content hash and a PDF download', async () => {
    mockReader()
    renderPage('/reports/r1/read?version=v1')
    expect(await screen.findByTestId('reader-hash')).toHaveTextContent(FROZEN)
    expect(screen.getByLabelText('Hash intact')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Download PDF/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'I have read the whole report' })).not.toBeInTheDocument()
  })

  it('names a load failure', async () => {
    mockReader({ fail: true })
    renderPage()
    expect(await screen.findByText('The report could not be loaded')).toBeInTheDocument()
  })
})
