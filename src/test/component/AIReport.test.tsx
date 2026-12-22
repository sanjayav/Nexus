/**
 * /reports/ai (src/features/reports/AIReport): ready state, AI switched off
 * for the organisation, the read-only demo and an expired trial, a failed
 * draft with retry, a draft with cited figures and its AI-generated label,
 * numerals the server flagged, and insertion into a report section, against
 * mocked /api/org-settings, /api/ai/draft, /api/ai/insert-draft and /api/reports.
 */
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { http, HttpResponse } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import { server } from '../server'
import { TestProviders } from '../providers'
import AIReport from '../../features/reports/AIReport'
import type { OrgAiAvailability } from '../../lib/api/orgSettings'
import type { AiDraftResponse } from '../../lib/api/ai'
import { LABEL, draftResponse, signIn, unavailable } from '../aiFixtures'

const AI_ON: OrgAiAvailability = {
  enabled: true,
  disabled_reason: null,
  provider: 'anthropic',
  provider_label: 'Anthropic Claude',
  model: 'claude-test',
  configured: true,
  supports: { pdf: true, images: true },
}

function mockSettings(ai: OrgAiAvailability) {
  server.use(
    http.get('/api/org-settings', () =>
      HttpResponse.json({
        settings: { org_id: 'o1', market: 'global', ai_enabled: ai.enabled },
        stored: true,
        effective: {
          default_locale: 'en',
          timezone: 'UTC',
          currency: null,
          fiscal_year_end: '12-31',
          ai_provider: ai.provider,
        },
        ai,
      }),
    ),
  )
}

/** `reply` is the draft the server returns, or null for a provider failure. */
function mockDraft(reply: AiDraftResponse | null) {
  const bodies: unknown[] = []
  server.use(
    http.post('/api/ai/draft', async ({ request }) => {
      bodies.push(await request.json())
      if (reply === null)
        return HttpResponse.json({ error: 'Upstream model timed out', code: 'server_error' }, { status: 500 })
      return HttpResponse.json(reply)
    }),
  )
  return bodies
}

const REPORT_ID = '77777777-7777-4777-8777-777777777777'
const SECTION_ID = '88888888-8888-4888-8888-888888888888'

/** One report in progress with one section the user may edit and one they may not. */
function mockReports() {
  const inserts: unknown[] = []
  const section = (id: string, number: string, title: string, edit: boolean) => ({
    id,
    number,
    title,
    revision: 3,
    can: { edit, submit: false, review: false, reopen: false, assign: false, accept: false },
  })
  server.use(
    http.get('/api/reports', ({ request }) => {
      const view = new URL(request.url).searchParams.get('view')
      if (view === 'list')
        return HttpResponse.json({
          reports: [{ id: REPORT_ID, title: '2026 Sustainability Report', state: 'drafting', year: 2026 }],
          periods: [],
          template: 'gri',
          outline: [],
          can: { create: true },
        })
      if (view === 'detail')
        return HttpResponse.json({
          report: { id: REPORT_ID, state: 'drafting', year: 2026 },
          sections: [
            section(SECTION_ID, '3', 'Climate and energy', true),
            section('99999999-9999-4999-8999-999999999999', '4', 'Governance', false),
          ],
        })
      return HttpResponse.json({ error: 'unexpected' }, { status: 404 })
    }),
    http.post('/api/ai/insert-draft', async ({ request }) => {
      inserts.push(await request.json())
      return HttpResponse.json({ ...LABEL, revision: 4, blockIds: ['ai-1'], citationIds: ['c-1'] })
    }),
  )
  return inserts
}

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={['/reports/ai']}>
      <TestProviders>
        <AIReport />
      </TestProviders>
    </MemoryRouter>,
  )

const draftButton = () => screen.findByRole('button', { name: 'Draft with AI' })

describe('AIReport', () => {
  it('loads ready to draft with the provider named', async () => {
    mockSettings(AI_ON)
    renderPage()
    expect(await screen.findByText('Ready to draft')).toBeInTheDocument()
    expect(screen.getByText('Anthropic Claude available')).toBeInTheDocument()
    expect(await draftButton()).toBeEnabled()
  })

  it('explains who can turn AI on when the organisation has switched it off', async () => {
    mockSettings({ ...AI_ON, enabled: false, disabled_reason: 'organisation' })
    renderPage()
    expect(await screen.findByText('AI drafting is switched off for your organisation')).toBeInTheDocument()
    expect(screen.getByText('AI drafting off')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'AI drafting unavailable' })).toBeDisabled()
    expect(screen.getByRole('link', { name: /Write in the disclosure editor/ })).toBeInTheDocument()
  })

  it('shows a recoverable error when the draft fails, and retries', async () => {
    mockSettings(AI_ON)
    const bodies = mockDraft(null)
    renderPage()
    await userEvent.click(await draftButton())
    expect(await screen.findByText(/The draft didn.t come back/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /try again|retry/i }))
    await waitFor(() => expect(bodies).toHaveLength(2))
  })

  it('drafts the chosen section with cited figures and the AI label', async () => {
    mockSettings(AI_ON)
    const bodies = mockDraft(draftResponse())
    renderPage()
    await userEvent.click(await draftButton())
    const draft = await screen.findByTestId('ai-draft')
    expect(bodies[0]).toEqual({ action: 'draft', framework: 'gri', section: 'GRI 302 Energy', tone: 'formal' })
    expect(draft).toHaveAttribute('data-ai-mark')
    expect(within(draft).getByTestId('ai-label')).toHaveTextContent('AI-generated')
    expect(within(draft).getByText('1,284.6 tCO₂e')).toBeInTheDocument()
    expect(within(draft).getByRole('link', { name: /^Source 1: GRI 305-1/ })).toBeInTheDocument()
    expect(within(draft).getByText('Based on 4 approved values from 2026.')).toBeInTheDocument()
    expect(screen.getByText(/A person must review it before it is published/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Draft again' })).toBeInTheDocument()
  })

  it('inserts the draft into a report section through the server, not the clipboard', async () => {
    mockSettings(AI_ON)
    mockDraft(draftResponse())
    const inserts = mockReports()
    const writeText = vi.fn()
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    renderPage()
    await userEvent.click(await draftButton())
    await screen.findByTestId('ai-draft')
    await userEvent.click(screen.getByRole('button', { name: 'Insert into report' }))

    const sheet = await screen.findByRole('dialog', { name: 'Insert into a report' })
    expect(await within(sheet).findByRole('combobox', { name: 'Report' })).toHaveValue(REPORT_ID)
    // Only the section the user may edit is offered.
    const sections = await within(sheet).findByRole('combobox', { name: 'Section' })
    expect(
      within(sections)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['3 Climate and energy'])
    await userEvent.click(within(sheet).getByRole('button', { name: 'Insert' }))
    await waitFor(() => expect(inserts).toHaveLength(1))
    expect(inserts[0]).toEqual({
      draftId: '11111111-1111-4111-8111-111111111111',
      sectionId: SECTION_ID,
      baseRevision: 3,
    })
    expect(writeText).not.toHaveBeenCalled()
  })

  it('flags numerals that match no approved value and asks for a confirmation before inserting', async () => {
    mockSettings(AI_ON)
    const text = 'Energy use fell 8.3% against the prior year.'
    mockDraft(
      draftResponse({
        text,
        segments: [{ t: 'text', text }],
        citations: [],
        numerals: { verified: false, unverified: [{ text: '8.3%', start: 16, end: 20 }] },
        grounding: { reportingYear: 2026, sources: 0 },
      }),
    )
    mockReports()
    renderPage()
    await userEvent.click(await draftButton())
    const draft = await screen.findByTestId('ai-draft')
    expect(draft.querySelector('[data-flagged-numeral]')).toHaveTextContent('8.3%')
    expect(within(draft).getByTestId('ai-flagged-summary')).toHaveTextContent(
      '1 figure matches no approved value: 8.3%',
    )
    expect(within(draft).getByText(/No approved values matched/)).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Insert into report' }))
    const sheet = await screen.findByRole('dialog', { name: 'Insert into a report' })
    await within(sheet).findByRole('combobox', { name: 'Section' })
    const insert = within(sheet).getByRole('button', { name: 'Insert' })
    expect(insert).toBeDisabled()
    await userEvent.click(
      within(sheet).getByRole('checkbox', { name: 'I have checked the 1 figure that matches no approved value.' }),
    )
    expect(insert).toBeEnabled()
  })

  it('cannot insert a draft the server could not store', async () => {
    mockSettings(AI_ON)
    mockDraft(draftResponse({ draftId: null }))
    renderPage()
    await userEvent.click(await draftButton())
    await screen.findByTestId('ai-draft')
    expect(screen.getByRole('button', { name: 'Insert into report' })).toBeDisabled()
  })

  it.each([
    ['the public demo', 'demo_read_only', 'AI is not available in the public demo'],
    ['an expired trial', 'trial_expired', 'Your free trial has ended'],
  ] as const)('is locked in %s', async (_name, reason, title) => {
    mockSettings(AI_ON)
    signIn()
    server.use(http.get('/api/ai/assistant', () => HttpResponse.json(unavailable(reason, reason === 'demo_read_only'))))
    renderPage()
    expect(await screen.findByText(title)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'AI drafting unavailable' })).toBeDisabled()
  })
})
