/**
 * /reports/ai (src/features/reports/AIReport): ready state, AI switched off
 * for the organisation, a failed draft with retry, and a successful draft
 * that carries its AI-generated label, against mocked /api/org-settings and
 * /api/ai/draft.
 */
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { server } from '../server'
import { TestProviders } from '../providers'
import AIReport from '../../features/reports/AIReport'
import type { OrgAiAvailability } from '../../lib/api/orgSettings'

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

/** `reply` is the draft text, or null for a provider failure. */
function mockDraft(reply: string | null) {
  const bodies: unknown[] = []
  server.use(
    http.post('/api/ai/draft', async ({ request }) => {
      bodies.push(await request.json())
      if (reply === null)
        return HttpResponse.json({ error: 'Upstream model timed out', code: 'server_error' }, { status: 500 })
      return HttpResponse.json({
        text: reply,
        usage: { tokensIn: 1200, tokensOut: 340 },
        ai_generated: true,
        ai_label: 'AI-generated',
        ai_provider: 'anthropic',
        ai_model: 'claude-test',
        locale: 'en',
      })
    }),
  )
  return bodies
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

  it('drafts the chosen section and labels the result as AI-generated', async () => {
    mockSettings(AI_ON)
    const bodies = mockDraft('Scope 1 emissions fell by **12%** against the 2025 baseline.')
    renderPage()
    await userEvent.click(await draftButton())
    expect(await screen.findByText(/against the 2025 baseline/)).toBeInTheDocument()
    expect(bodies[0]).toMatchObject({ framework: 'gri', tone: 'formal' })
    expect(screen.getAllByText('AI-generated').length).toBeGreaterThan(0)
    expect(screen.getByText(/A person must review it before it is published/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Draft again' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Insert into report' })).toBeInTheDocument()
  })
})
