/**
 * /public/report/:token (src/features/reports/PublicReport): a published
 * report behind a share link — the typeset document with its sign-off and
 * verify link, the password gate (wrong, then right password), and a revoked
 * link. Mocked /api/reports?view=public.
 */
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { server } from '../server'
import { TestProviders } from '../providers'
import PublicReport from '../../features/reports/PublicReport'
import type { PublicReportResult } from '../../features/reports/api'

const CONTENT_HASH = '9f2c7a1e4b6d8f0a3c5e7b9d1f3a5c7e9b1d3f5a7c9e1b3d5f7a9c1e3b5d7f9a'

const REPORT: PublicReportResult = {
  ok: true,
  passwordProtected: false,
  market: 'global',
  report: {
    organisation: 'Aeiforo Demo Ltd',
    title: '2026 Sustainability Report',
    period: { year: 2026, label: '2026' },
    locale: 'en',
    publishedAt: '2026-12-01T09:00:00Z',
    publishedBy: 'Test Admin',
    verificationToken: 'vtok-1',
    pdfSha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    contentHash: CONTENT_HASH,
    snapshotAvailable: true,
    sections: [
      {
        number: '1',
        chapter: '1. About this report',
        title: 'About this report',
        paragraphs: [{ type: 'p', text: 'This report covers calendar year 2026.' }],
      },
      {
        number: '2.1',
        chapter: '2. Environment',
        title: 'Climate and energy',
        paragraphs: [{ type: 'p', text: 'Scope 1 emissions were 1,250 tCO2e.' }],
      },
    ],
    metrics: [],
    narratives: [],
    signoff: {
      versionLabel: 'v1.0',
      contentHash: CONTENT_HASH,
      signatures: [{ name: 'Helen Ward', signedAt: '2026-11-25T09:00:00Z' }],
      board: { meetingDate: '2026-11-28', resolutionNo: 'BR-2026-14' },
    },
  },
}

/** `password` set → the link is protected by it; 'revoked' → 410. */
function mockPublic(mode: { password?: string } | 'revoked' = {}) {
  server.use(
    http.get('/api/reports', ({ request }) => {
      if (mode === 'revoked')
        return HttpResponse.json({ error: 'This link is no longer active', code: 'link_revoked' }, { status: 410 })
      const given = request.headers.get('x-share-password')
      if (mode.password && !given)
        return HttpResponse.json({ error: 'Password required', code: 'password_required' }, { status: 401 })
      if (mode.password && given !== mode.password)
        return HttpResponse.json({ error: 'Wrong password', code: 'password_invalid' }, { status: 401 })
      return HttpResponse.json({ ...REPORT, passwordProtected: !!mode.password })
    }),
  )
}

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={['/public/report/share-1']}>
      <TestProviders>
        <Routes>
          <Route path="/public/report/:token" element={<PublicReport />} />
        </Routes>
      </TestProviders>
    </MemoryRouter>,
  )

describe('PublicReport', () => {
  it('renders the published document, its sign-off and the verify link', async () => {
    mockPublic()
    renderPage()
    expect(await screen.findByRole('heading', { level: 1, name: '2026 Sustainability Report' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: '2. Environment' })).toBeInTheDocument()
    expect(screen.getByText('Scope 1 emissions were 1,250 tCO2e.')).toBeInTheDocument()
    const signoff = screen.getByRole('heading', { name: 'Version and sign-off' }).closest('section')!
    expect(within(signoff).getByText(CONTENT_HASH)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Verify this report/ })).toHaveAttribute('href', '/verify/vtok-1')
  })

  it('asks for the password, rejects a wrong one and opens with the right one', async () => {
    const user = userEvent.setup()
    mockPublic({ password: 'board-2026' })
    renderPage()
    expect(await screen.findByRole('heading', { name: 'This report is password protected' })).toBeInTheDocument()
    await user.type(screen.getByLabelText('Password'), 'nope')
    await user.click(screen.getByRole('button', { name: 'Open report' }))
    expect(await screen.findByText('Wrong password.')).toBeInTheDocument()

    await user.clear(screen.getByLabelText('Password'))
    await user.type(screen.getByLabelText('Password'), 'board-2026')
    await user.click(screen.getByRole('button', { name: 'Open report' }))
    expect(await screen.findByRole('heading', { level: 1, name: '2026 Sustainability Report' })).toBeInTheDocument()
  })

  it('explains a revoked or expired link', async () => {
    mockPublic('revoked')
    renderPage()
    expect(await screen.findByText('This link is no longer active')).toBeInTheDocument()
  })
})
