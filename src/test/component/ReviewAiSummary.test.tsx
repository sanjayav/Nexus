/**
 * The AI summary at the top of a submission in the review queue
 * (src/features/workflow/queue/ReviewAiSummary), against a mocked
 * /api/ai/review-summary.
 */
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { server } from '../server'
import { TestProviders } from '../providers'
import ReviewAiSummary from '../../features/workflow/queue/ReviewAiSummary'
import type { QuestionAssignment } from '../../lib/api/assignments'
import type { AiAvailability } from '../../lib/api/ai'
import { AVAILABLE, CITE_SCOPE1, LABEL, signIn, unavailable } from '../aiFixtures'

const ASSIGNMENT = {
  id: '66666666-6666-4666-8666-666666666666',
  line_item: 'Direct (Scope 1) GHG emissions',
  line_item_zh: null,
  rowVersion: 7,
} as unknown as QuestionAssignment

const SUMMARY = {
  ...LABEL,
  assignmentId: ASSIGNMENT.id,
  rowVersion: 7,
  cached: false,
  generatedAt: '2026-12-22T08:30:00.000Z',
  summary: 'Scope 1 was submitted at 1,284.6 tCO₂e [c1], up on the prior year.',
  points: [
    { kind: 'change', text: 'The value is 12.4% above 2025.' },
    { kind: 'anomaly', text: 'One data check fired: a year-on-year jump above 10%.' },
    { kind: 'evidence', text: 'Two files are attached; both are gas invoices.' },
  ],
  facts: {
    status: 'submitted',
    value: '1284.6',
    unit: 'tCO₂e',
    priorValue: '1142.9',
    priorYear: 2025,
    deltaPct: 12.4,
    evidenceCount: 2,
    anomalies: [{ type: 'yoy_jump', severity: 'warning', headline: 'Year-on-year jump' }],
  },
  citations: [CITE_SCOPE1],
  numerals: { verified: true, unverified: [] },
  usage: { tokensIn: 500, tokensOut: 90, cached: 0 },
}

function mock(availability: AiAvailability, reply: (body: { regenerate?: boolean }) => Response) {
  const bodies: Array<{ regenerate?: boolean }> = []
  server.use(
    http.get('/api/ai/assistant', () => HttpResponse.json(availability)),
    http.post('/api/ai/review-summary', async ({ request }) => {
      const body = (await request.json()) as { regenerate?: boolean }
      bodies.push(body)
      return reply(body)
    }),
  )
  return bodies
}

const renderSummary = () =>
  render(
    <MemoryRouter>
      <TestProviders>
        <ReviewAiSummary a={ASSIGNMENT} />
      </TestProviders>
    </MemoryRouter>,
  )

beforeEach(() => signIn())

describe('ReviewAiSummary', () => {
  it('summarises the submission: what changed, checks, evidence, server facts and the AI label', async () => {
    const bodies = mock(AVAILABLE, () => HttpResponse.json(SUMMARY))
    renderSummary()
    const block = await screen.findByTestId('ai-review-summary', undefined, { timeout: 3000 })
    expect(bodies).toEqual([{ assignmentId: ASSIGNMENT.id, regenerate: false }])
    expect(block).toHaveAttribute('data-ai-mark')
    expect(within(block).getByTestId('ai-label')).toHaveTextContent('AI-generated')
    expect(within(block).getByText(/Scope 1 was submitted at 1,284.6 tCO₂e/)).toBeInTheDocument()
    expect(within(block).getByRole('link', { name: /^Source 1:/ })).toBeInTheDocument()
    expect(within(block).getByText('The value is 12.4% above 2025.')).toBeInTheDocument()
    expect(within(block).getByText(/One data check fired/)).toBeInTheDocument()
    expect(within(block).getByText(/Two files are attached/)).toBeInTheDocument()
    // The figures strip comes from the server, with the change as sign and arrow (never colour).
    const facts = within(block).getByLabelText('Stored facts')
    expect(within(facts).getByText('1142.9 tCO₂e')).toBeInTheDocument()
    expect(within(facts).getByText('↑ +12.4%')).toBeInTheDocument()
    expect(within(facts).getByText('2 files')).toBeInTheDocument()
    expect(within(facts).getByText('1 flag')).toBeInTheDocument()
  })

  it('asks the model again on "Regenerate"', async () => {
    const bodies = mock(AVAILABLE, (body) =>
      HttpResponse.json(body.regenerate ? { ...SUMMARY, summary: 'A fresh summary.' } : SUMMARY),
    )
    renderSummary()
    const block = await screen.findByTestId('ai-review-summary', undefined, { timeout: 3000 })
    await userEvent.click(within(block).getByRole('button', { name: 'Regenerate' }))
    expect(await screen.findByText('A fresh summary.')).toBeInTheDocument()
    expect(bodies.at(-1)).toEqual({ assignmentId: ASSIGNMENT.id, regenerate: true })
  })

  it.each([
    ['AI off', unavailable('ai_disabled')],
    ['not configured', unavailable('ai_not_configured')],
    ['public demo', unavailable('demo_read_only', true)],
    ['expired trial', unavailable('trial_expired')],
  ])('collapses to nothing and makes no call: %s', async (_name, availability) => {
    const bodies = mock(availability, () => HttpResponse.json(SUMMARY))
    const { container } = renderSummary()
    await new Promise((r) => setTimeout(r, 800))
    expect(container).toBeEmptyDOMElement()
    expect(bodies).toHaveLength(0)
  })

  it('collapses when the server refuses (AI switched off meanwhile)', async () => {
    mock(AVAILABLE, () => HttpResponse.json({ error: 'off', code: 'ai_disabled' }, { status: 403 }))
    const { container } = renderSummary()
    await waitFor(() => expect(container).toBeEmptyDOMElement(), { timeout: 3000 })
  })

  it('shrinks to one quiet line with a retry when the summary cannot be produced', async () => {
    let fail = true
    mock(AVAILABLE, () =>
      fail
        ? HttpResponse.json({ error: 'Too many requests', code: 'rate_limited', retryAfter: 10 }, { status: 429 })
        : HttpResponse.json(SUMMARY),
    )
    renderSummary()
    const line = await screen.findByTestId('ai-review-summary-error', undefined, { timeout: 3000 })
    expect(line).toHaveTextContent('Too many AI requests')
    fail = false
    await userEvent.click(within(line).getByRole('button', { name: 'Try again' }))
    expect(await screen.findByTestId('ai-review-summary')).toBeInTheDocument()
  })
})
