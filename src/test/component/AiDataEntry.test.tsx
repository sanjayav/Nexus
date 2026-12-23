/**
 * AI on the data-entry form: extraction of a value from uploaded evidence
 * (src/components/value-entry/AiExtractionPanel) and "Explain this value"
 * (src/components/ai/ExplainValue). Mocked /api/ai/*; no model is called.
 */
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { server } from '../server'
import { TestProviders } from '../providers'
import AiExtractionPanel from '../../components/value-entry/AiExtractionPanel'
import ExplainValue from '../../components/ai/ExplainValue'
import type { AiAvailability } from '../../lib/api/ai'
import { AVAILABLE, CITE_EVIDENCE, CITE_SCOPE1, LABEL, signIn, unavailable } from '../aiFixtures'

const EXTRACTION = {
  extraction: {
    id: '00000000-0000-4000-8000-000000000099',
    value: 1234.5,
    unit: 'kWh',
    period: 'Q1 2026',
    supplier: 'Example Power Co',
    confidence: 0.92,
    reasoning: 'Found "Total energy consumed: 1234.5 kWh" on page 1.',
    additionalNotes: null,
  },
  usage: { tokensIn: 1200, tokensOut: 80, cached: 800 },
  ...LABEL,
}

function mock(availability: AiAvailability, extract: () => Response = () => HttpResponse.json(EXTRACTION)) {
  const calls: unknown[] = []
  server.use(
    http.get('/api/ai/assistant', () => HttpResponse.json(availability)),
    http.post('/api/ai/extract-evidence', async ({ request }) => {
      calls.push(await request.json())
      return extract()
    }),
  )
  return calls
}

const wrap = (ui: React.ReactNode) =>
  render(
    <MemoryRouter>
      <TestProviders>{ui}</TestProviders>
    </MemoryRouter>,
  )

let n = 0
const freshId = () => `ev-${++n}`

beforeEach(() => signIn())

describe('AiExtractionPanel', () => {
  it('reads a just-uploaded file by itself and suggests the value with its source and label', async () => {
    const calls = mock(AVAILABLE)
    const onAccept = vi.fn()
    const evidenceId = freshId()
    wrap(
      <AiExtractionPanel
        evidenceId={evidenceId}
        filename="electricity-q1.pdf"
        questionnaireItemId="q1"
        expectedUnit="kWh"
        onAccept={onAccept}
        autoStart
      />,
    )
    const row = await screen.findByTestId('ai-extraction')
    expect(calls).toEqual([{ evidenceId, questionnaireItemId: 'q1', expectedUnit: 'kWh' }])
    expect(row).toHaveAttribute('data-ai-mark')
    expect(within(row).getByTestId('ai-label')).toHaveTextContent('AI-generated')
    expect(within(row).getByText('Suggested value')).toBeInTheDocument()
    expect(within(row).getByText('1,234.5')).toBeInTheDocument()
    expect(within(row).getByText('kWh')).toBeInTheDocument()
    // The source file is a chip on the suggestion.
    expect(within(row).getByRole('button', { name: /electricity-q1\.pdf/ })).toBeInTheDocument()
    expect(within(row).getByText('High confidence · 92%')).toBeInTheDocument()

    await userEvent.click(within(row).getByRole('button', { name: 'Accept' }))
    expect(onAccept).toHaveBeenCalledWith(EXTRACTION.extraction, LABEL)
    // The label stays after acceptance.
    expect(screen.getByTestId('ai-label')).toHaveTextContent('AI-generated')
    expect(screen.getByText(/Applied to the value field/)).toBeInTheDocument()
  })

  it('reads a file only once per session, even if the panel is mounted again', async () => {
    const calls = mock(AVAILABLE)
    const evidenceId = freshId()
    const ui = <AiExtractionPanel evidenceId={evidenceId} filename="a.pdf" onAccept={() => {}} autoStart />
    const first = wrap(ui)
    await screen.findByTestId('ai-extraction')
    first.unmount()
    wrap(ui)
    expect(await screen.findByRole('button', { name: 'Extract the value from a.pdf' })).toBeInTheDocument()
    expect(calls).toHaveLength(1)
  })

  it('Dismiss drops the suggestion without touching the form', async () => {
    mock(AVAILABLE)
    const onAccept = vi.fn()
    wrap(<AiExtractionPanel evidenceId={freshId()} filename="a.pdf" onAccept={onAccept} autoStart />)
    const row = await screen.findByTestId('ai-extraction')
    await userEvent.click(within(row).getByRole('button', { name: 'Dismiss' }))
    expect(screen.queryByTestId('ai-extraction')).not.toBeInTheDocument()
    expect(onAccept).not.toHaveBeenCalled()
  })

  it('does not start by itself for a file that was already there', async () => {
    const calls = mock(AVAILABLE)
    wrap(<AiExtractionPanel evidenceId={freshId()} filename="old.pdf" onAccept={() => {}} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Extract the value from old.pdf' }))
    await screen.findByTestId('ai-extraction')
    expect(calls).toHaveLength(1)
  })

  it('warns on a low-confidence reading', async () => {
    mock(AVAILABLE, () =>
      HttpResponse.json({ ...EXTRACTION, extraction: { ...EXTRACTION.extraction, confidence: 0.31 } }),
    )
    wrap(<AiExtractionPanel evidenceId={freshId()} filename="a.pdf" onAccept={() => {}} autoStart />)
    expect(await screen.findByText('Low confidence · 31%')).toBeInTheDocument()
  })

  it('shows a failure with a retry', async () => {
    let fail = true
    mock(AVAILABLE, () =>
      fail
        ? HttpResponse.json({ error: 'No value found in the file.', code: 'ai_extraction_failed' }, { status: 422 })
        : HttpResponse.json(EXTRACTION),
    )
    wrap(<AiExtractionPanel evidenceId={freshId()} filename="a.pdf" onAccept={() => {}} autoStart />)
    expect(await screen.findByRole('alert')).toHaveTextContent('No value found in the file.')
    fail = false
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByTestId('ai-extraction')).toBeInTheDocument()
  })

  it.each([
    ['AI off', unavailable('ai_disabled')],
    ['public demo', unavailable('demo_read_only', true)],
    ['expired trial', unavailable('trial_expired')],
  ])('renders nothing and calls nothing: %s', async (_name, availability) => {
    const calls = mock(availability)
    const { container } = wrap(
      <AiExtractionPanel evidenceId={freshId()} filename="a.pdf" onAccept={() => {}} autoStart />,
    )
    await waitFor(() => expect(container).toBeEmptyDOMElement())
    await new Promise((r) => setTimeout(r, 30))
    expect(container).toBeEmptyDOMElement()
    expect(calls).toHaveLength(0)
  })
})

describe('ExplainValue', () => {
  const EXPLAIN = {
    ...LABEL,
    assignmentId: 'a-1',
    text: 'The value is 4.2% above 2025 [c1]. One invoice supports it [c2].',
    citations: [CITE_SCOPE1, CITE_EVIDENCE],
    numerals: { verified: true, unverified: [] },
    usage: { tokensIn: 300, tokensOut: 60, cached: 0 },
  }

  it('explains on request with cited sources and the AI label, and can be hidden', async () => {
    const calls: unknown[] = []
    server.use(
      http.get('/api/ai/assistant', () => HttpResponse.json(AVAILABLE)),
      http.post('/api/ai/explain-value', async ({ request }) => {
        calls.push(await request.json())
        return HttpResponse.json(EXPLAIN)
      }),
    )
    wrap(<ExplainValue assignmentId="55555555-5555-4555-8555-555555555555" />)
    await userEvent.click(await screen.findByRole('button', { name: 'Explain this value' }))
    const block = await screen.findByTestId('ai-explain')
    expect(calls).toEqual([{ assignmentId: '55555555-5555-4555-8555-555555555555' }])
    expect(block).toHaveAttribute('data-ai-mark')
    expect(within(block).getByTestId('ai-label')).toHaveTextContent('AI-generated')
    expect(within(block).getByText(/The value is 4.2% above 2025/)).toBeInTheDocument()
    expect(within(block).getByRole('link', { name: /^Source 1:/ })).toHaveAttribute(
      'href',
      '/data/entry/q-305-1?assignment=a-1',
    )
    expect(within(block).getByText('2 sources')).toBeInTheDocument()
    await userEvent.click(within(block).getByRole('button', { name: 'Hide' }))
    expect(screen.queryByTestId('ai-explain')).not.toBeInTheDocument()
  })

  it('is absent when AI is off', async () => {
    server.use(http.get('/api/ai/assistant', () => HttpResponse.json(unavailable('ai_disabled'))))
    const { container } = wrap(<ExplainValue assignmentId="a-1" />)
    await waitFor(() => expect(container).toBeEmptyDOMElement())
  })
})
