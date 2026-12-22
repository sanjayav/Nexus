/**
 * /verify/:token (src/features/reports/VerifyReport): the public verdict.
 * The server's checks pass and the browser recomputes the same content hash;
 * the frozen content was tampered with so the browser's own hash disagrees;
 * and an unknown verification code. Mocked /api/reports?view=verify.
 */
import { createHash } from 'node:crypto'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { server } from '../server'
import { TestProviders } from '../providers'
import VerifyReport from '../../features/reports/VerifyReport'
import type { VerifyResult } from '../../features/reports/api'
import { canonicalJson } from '../../../shared/reports/canonical'

const CONTENT = {
  report: { title: '2026 Sustainability Report' },
  sections: [{ number: '1', title: 'About this report' }],
}
const CONTENT_HASH = createHash('sha256').update(canonicalJson(CONTENT)).digest('hex')
const PDF_HASH = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'

function result(over: Partial<VerifyResult> = {}): VerifyResult {
  return {
    verified: true,
    checks: [
      { key: 'pdf', ok: true },
      { key: 'content', ok: true },
      { key: 'signatures', ok: true },
      { key: 'board', ok: true },
    ],
    organisation: 'Aeiforo Demo Ltd',
    market: 'global',
    framework: 'gri',
    year: 2026,
    locale: 'en',
    published: { at: '2026-12-01T09:00:00Z', by: 'Test Admin', version: 1 },
    pdf: { sha256: PDF_HASH, size: 482_113 },
    anchor: null,
    report: {
      title: '2026 Sustainability Report',
      label: 'v1.0',
      candidateLabel: 'v1.0-rc1',
      state: 'published',
      contentHash: CONTENT_HASH,
      recomputedHash: CONTENT_HASH,
      frozenAt: '2026-11-20T09:00:00Z',
      board: { meetingDate: '2026-11-28', resolutionNo: 'BR-2026-14', session: null },
      signatures: [{ name: 'Helen Ward', signedAt: '2026-11-25T09:00:00Z', contentHash: CONTENT_HASH }],
    },
    content: CONTENT,
    ...over,
  }
}

function mockVerify(reply: VerifyResult | 'unknown') {
  server.use(
    http.get('/api/reports', () =>
      reply === 'unknown'
        ? HttpResponse.json({ error: 'Unknown verification code', code: 'not_found' }, { status: 404 })
        : HttpResponse.json(reply),
    ),
  )
}

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={['/verify/tok-123']}>
      <TestProviders>
        <Routes>
          <Route path="/verify/:token" element={<VerifyReport />} />
        </Routes>
      </TestProviders>
    </MemoryRouter>,
  )

describe('VerifyReport', () => {
  it('gives one verdict, then every check including the browser recompute', async () => {
    mockVerify(result())
    renderPage()
    expect(await screen.findByTestId('verify-verdict')).toHaveTextContent('Verified: this is the published report')
    expect(screen.getByTestId('check-pdf')).toHaveTextContent('The stored PDF matches its published SHA-256.')
    expect(screen.getByTestId('check-signatures')).toHaveTextContent('Every signature was given on this content hash.')
    expect(
      await screen.findByText('Your browser recomputed the content hash independently: it matches.'),
    ).toBeInTheDocument()
    expect(screen.getAllByText(CONTENT_HASH).length).toBeGreaterThan(0)
  })

  it('fails the verdict when the browser recomputes a different content hash', async () => {
    mockVerify(result({ content: { ...CONTENT, sections: [{ number: '1', title: 'Edited after signing' }] } }))
    renderPage()
    expect(await screen.findByText('Your browser recomputed the content hash: it does NOT match.')).toBeInTheDocument()
    expect(screen.getByTestId('verify-verdict')).toHaveTextContent('Verification failed')
  })

  it('names a failing server check', async () => {
    mockVerify(
      result({
        verified: false,
        checks: [
          { key: 'pdf', ok: false },
          { key: 'content', ok: true },
          { key: 'signatures', ok: true },
          { key: 'board', ok: true },
        ],
      }),
    )
    renderPage()
    expect(await screen.findByTestId('verify-verdict')).toHaveTextContent('Verification failed')
    expect(screen.getByTestId('check-pdf')).toHaveTextContent('The stored PDF does not match its published SHA-256.')
  })

  it('explains an unknown verification code', async () => {
    mockVerify('unknown')
    renderPage()
    expect(await screen.findByText('Unknown verification code')).toBeInTheDocument()
    expect(screen.queryByTestId('verify-verdict')).not.toBeInTheDocument()
  })
})
