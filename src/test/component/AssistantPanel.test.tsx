/**
 * The AI assistant column (src/features/assistant/AssistantPanel): gated
 * states, a streamed answer with numbered sources, steps, actions,
 * follow-ups and the AI label, the "not enough data" style, limits, stop,
 * the JSON fallback and the page-context chips. /api/ai/assistant is mocked;
 * no model is called.
 */
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { server } from '../server'
import { TestProviders } from '../providers'
import AssistantPanel from '../../features/assistant/AssistantPanel'
import { forgetConversation } from '../../features/assistant/useConversation'
import { FrameworkContext, getFramework } from '../../lib/frameworks'
import type { AiAvailability } from '../../lib/api/ai'
import type { AssistantPrompt } from '../../lib/assistantSlot'
import { AVAILABLE, LABEL, liveStream, result, runEvents, signIn, sseResponse, unavailable } from '../aiFixtures'

const GRI = getFramework('gri')!

function mockAvailability(a: AiAvailability) {
  server.use(
    http.get('/api/ai/assistant', () => HttpResponse.json(a)),
    http.get('/api/reporting-year/active', () => HttpResponse.json({ id: 'ry-26', year: 2026, status: 'open' })),
  )
}

/** Answers every question with `reply()` and records the request bodies. */
function mockAsk(reply: (body: { stream?: boolean }) => Response | Promise<Response>) {
  const bodies: Array<Record<string, unknown>> = []
  server.use(
    http.post('/api/ai/assistant', async ({ request }) => {
      const body = (await request.json()) as Record<string, unknown>
      bodies.push(body)
      return reply(body)
    }),
  )
  return bodies
}

function renderPanel(opts: { prompt?: AssistantPrompt | null; route?: string } = {}) {
  const onClose = vi.fn()
  render(
    <MemoryRouter initialEntries={[opts.route ?? '/workflow/review']}>
      <TestProviders>
        <FrameworkContext.Provider value={{ active: GRI, setActive: () => {}, enabled: ['gri'], setEnabled: () => {} }}>
          <AssistantPanel prompt={opts.prompt ?? null} onClose={onClose} />
        </FrameworkContext.Provider>
      </TestProviders>
    </MemoryRouter>,
  )
  return { onClose }
}

const question = () => screen.findByRole('textbox', { name: 'Question' })
async function ask(text: string) {
  await userEvent.type(await question(), `${text}{Enter}`)
}

beforeEach(() => {
  forgetConversation()
  signIn()
})

describe('AssistantPanel: gated states', () => {
  it('says AI is off and links an administrator to the setting', async () => {
    mockAvailability(unavailable('ai_disabled'))
    renderPanel()
    expect(await screen.findByText('AI is off for this organisation')).toBeInTheDocument()
    expect(screen.getByText(/You can turn them on in Settings/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open AI settings' })).toHaveAttribute('href', '/settings?tab=ai')
    expect(screen.queryByRole('textbox', { name: 'Question' })).not.toBeInTheDocument()
  })

  it('tells a member whom to ask, with no link to a setting they cannot change', async () => {
    signIn(['dashboard.view'])
    mockAvailability(unavailable('ai_disabled'))
    renderPanel()
    expect(await screen.findByText(/An administrator can turn them on in Settings/)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Open AI settings' })).not.toBeInTheDocument()
  })

  it('says when the deployment has no AI provider', async () => {
    mockAvailability(unavailable('ai_not_configured'))
    renderPanel()
    expect(await screen.findByText('AI is not set up on this deployment')).toBeInTheDocument()
    expect(screen.getByTestId('ai-gate')).toHaveAttribute('data-reason', 'ai_not_configured')
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })

  it('blocks the read-only public demo and offers a trial', async () => {
    mockAvailability(unavailable('demo_read_only', true))
    renderPanel()
    expect(await screen.findByText('AI is not available in the public demo')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Start free trial' })).toHaveAttribute('href', '/signup')
  })

  it('allows the demo when the server says its assistant is enabled', async () => {
    mockAvailability({ ...AVAILABLE, demo: true })
    renderPanel()
    expect(await question()).toBeInTheDocument()
    expect(screen.getByText(/Public demo: answers come from the demo data/)).toBeInTheDocument()
  })

  it('pauses on an expired trial', async () => {
    mockAvailability(unavailable('trial_expired'))
    renderPanel()
    expect(await screen.findByText('Your free trial has ended')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'See how to continue' })).toHaveAttribute(
      'href',
      '/settings/workspace-access',
    )
  })

  it('switches to the gated state when a question is refused, without an error bubble', async () => {
    mockAvailability(AVAILABLE)
    mockAsk(() => HttpResponse.json({ error: 'AI is off', code: 'ai_disabled' }, { status: 403 }))
    renderPanel()
    await ask('What changed?')
    expect(await screen.findByText('AI is off for this organisation')).toBeInTheDocument()
    expect(screen.queryByTestId('assistant-error')).not.toBeInTheDocument()
  })
})

describe('AssistantPanel: answers', () => {
  it('streams an answer with numbered source chips, sources, steps, actions, follow-ups and the AI label', async () => {
    mockAvailability(AVAILABLE)
    const bodies = mockAsk(() => sseResponse(runEvents()))
    renderPanel()
    await ask('What were Scope 1 emissions?')

    expect(await screen.findByText(/Scope 1 emissions were 1,284.6 tCO₂e in 2026/)).toBeInTheDocument()
    // The question is sent with the page context.
    expect(bodies[0]).toMatchObject({
      messages: [{ role: 'user', content: 'What were Scope 1 emissions?' }],
      context: { route: '/workflow/review', scope: 'page', reportingYear: 2026, frameworkId: 'gri' },
    })
    // The [c1] / [c2] markers became chips 1 and 2 that open the cited record.
    const chip1 = screen.getByRole('link', { name: 'Source 1: GRI 305-1 Scope 1 (Shanghai site)' })
    expect(chip1).toHaveAttribute('href', '/data/entry/q-305-1?assignment=a-1')
    expect(chip1).toHaveTextContent('1')
    expect(screen.getByRole('link', { name: 'Source 2: gas-invoice-q4.pdf' })).toHaveAttribute(
      'href',
      '/data/evidence?file=ev-9',
    )
    expect(screen.queryByText(/\[c1\]/)).not.toBeInTheDocument()
    const sources = screen.getByRole('region', { name: 'Sources' })
    expect(within(sources).getByText('2 sources')).toBeInTheDocument()
    expect(within(sources).getByText(/Approved value · 1284.6 tCO₂e · 2026/)).toBeInTheDocument()
    // The label is on the answer.
    expect(screen.getByTestId('ai-label')).toHaveTextContent('AI-generated')
    // Steps are collapsed until asked for.
    expect(screen.queryByText('Reading approved values')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '1 step' }))
    expect(screen.getByText('Reading approved values')).toBeInTheDocument()
    expect(screen.getByText(/12 values/)).toBeInTheDocument()
    // A proposed action is a link, nothing more.
    expect(screen.getByRole('link', { name: /Review the Scope 1 submission/ })).toHaveAttribute(
      'href',
      '/workflow/review?item=a-1',
    )
    // A follow-up pill asks the next question with the conversation so far.
    await userEvent.click(screen.getByRole('button', { name: 'How does that compare with 2025?' }))
    await waitFor(() => expect(bodies).toHaveLength(2))
    expect((bodies[1]?.messages as unknown[]).length).toBe(3)
    await waitFor(() => expect(screen.getAllByTestId('ai-label')).toHaveLength(2))
  })

  it('shows the running step and a caret while streaming, and Stop ends the run', async () => {
    mockAvailability(AVAILABLE)
    const live = liveStream()
    mockAsk(() => live.response)
    renderPanel()
    await ask('What were Scope 1 emissions?')

    const events = runEvents()
    live.push(events[0], events[1])
    expect(await screen.findByTestId('assistant-step')).toHaveTextContent('Reading approved values')
    expect(document.querySelector('[data-ai-caret]')).toBeInTheDocument()
    live.push(events[2], events[3], { event: 'text', data: { delta: 'Scope 1 emissions were 1,284.6 [c' } })
    // Text arrives; the half-received marker is held back.
    expect(await screen.findByText(/Scope 1 emissions were 1,284.6/)).toBeInTheDocument()
    expect(screen.queryByText(/\[c/)).not.toBeInTheDocument()
    expect(screen.getByTestId('ai-label')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Stop' }))
    expect(await screen.findByText('Stopped before the answer was complete.')).toBeInTheDocument()
    expect(document.querySelector('[data-ai-caret]')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Send' })).toBeInTheDocument()
  })

  it('falls back to the JSON form when the stream fails to open', async () => {
    mockAvailability(AVAILABLE)
    const bodies = mockAsk((body) =>
      body.stream === false ? HttpResponse.json({ ...result(), ...LABEL }) : HttpResponse.error(),
    )
    renderPanel()
    await ask('What were Scope 1 emissions?')
    expect(await screen.findByText(/Scope 1 emissions were 1,284.6 tCO₂e in 2026/)).toBeInTheDocument()
    expect(bodies.map((b) => b.stream)).toEqual([undefined, false])
    expect(screen.getByTestId('ai-label')).toHaveTextContent('AI-generated')
  })

  it('has a distinct "not enough data" answer', async () => {
    mockAvailability(AVAILABLE)
    mockAsk(() =>
      sseResponse(
        runEvents(
          result({
            text: 'No approved Scope 3 values exist for 2026 yet.',
            citations: [],
            actions: [{ id: 'a', label: 'Enter Scope 3 data', href: '/my-tasks', kind: 'enter_data' }],
            followUps: [],
            stopReason: 'insufficient_data',
          }),
        ),
      ),
    )
    renderPanel()
    await ask('What were Scope 3 emissions?')
    const block = await screen.findByTestId('assistant-insufficient')
    expect(within(block).getByText('Not enough data to answer')).toBeInTheDocument()
    expect(within(block).getByText('No approved Scope 3 values exist for 2026 yet.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Enter Scope 3 data/ })).toHaveAttribute('href', '/my-tasks')
    expect(screen.getByTestId('ai-label')).toBeInTheDocument()
  })

  it('calls out a figure the server could not match to a source', async () => {
    mockAvailability(AVAILABLE)
    const text = 'Emissions fell 12.5% to 1,284.6 tCO₂e [c1].'
    mockAsk(() =>
      sseResponse(
        runEvents(result({ text, numerals: { verified: false, unverified: [{ text: '12.5%', start: 15, end: 20 }] } })),
      ),
    )
    renderPanel()
    await ask('How did emissions change?')
    await screen.findByText(/1 figure in this answer could not be matched to a source/)
    const flagged = document.querySelector('[data-flagged-numeral]')
    expect(flagged).toHaveTextContent('12.5%')
  })

  it('explains a rate limit with the wait and lets the user retry', async () => {
    mockAvailability(AVAILABLE)
    let calls = 0
    mockAsk(() => {
      calls++
      return calls === 1
        ? HttpResponse.json({ error: 'Too many requests', code: 'rate_limited', retryAfter: 20 }, { status: 429 })
        : sseResponse(runEvents())
    })
    renderPanel()
    await ask('What were Scope 1 emissions?')
    const error = await screen.findByTestId('assistant-error')
    expect(error).toHaveAttribute('data-code', 'rate_limited')
    expect(error).toHaveTextContent('Try again in 20 seconds')
    await userEvent.click(within(error).getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText(/Scope 1 emissions were 1,284.6 tCO₂e in 2026/)).toBeInTheDocument()
  })

  it('explains an exhausted daily budget without offering a retry', async () => {
    mockAvailability(AVAILABLE)
    mockAsk(() => HttpResponse.json({ error: 'Budget used', code: 'ai_budget_exceeded' }, { status: 429 }))
    renderPanel()
    await ask('What were Scope 1 emissions?')
    const error = await screen.findByTestId('assistant-error')
    expect(error).toHaveTextContent("used today's AI allowance")
    expect(within(error).queryByRole('button')).not.toBeInTheDocument()
  })

  it('shows a failure reported inside the stream and keeps the text that arrived', async () => {
    mockAvailability(AVAILABLE)
    const error = { code: 'ai_provider_failed', message: 'The model did not answer.', retryable: true }
    mockAsk(() =>
      sseResponse([
        runEvents()[0],
        { event: 'text', data: { delta: 'Scope 1 emissions were' } },
        { event: 'error', data: error },
        {
          event: 'done',
          data: result({ text: '', citations: [], actions: [], followUps: [], stopReason: 'error', error }),
        },
      ]),
    )
    renderPanel()
    await ask('What were Scope 1 emissions?')
    expect(await screen.findByTestId('assistant-error')).toHaveTextContent('The model did not answer.')
    expect(screen.getByText('Scope 1 emissions were')).toBeInTheDocument()
  })
})

describe('AssistantPanel: context, hand-off and keyboard', () => {
  it('shows what is sent as chips and stops sending a chip the user removes', async () => {
    mockAvailability(AVAILABLE)
    const bodies = mockAsk(() => sseResponse(runEvents()))
    renderPanel()
    await question()
    const chips = await screen.findByRole('list', { name: 'Context sent with the question' })
    expect(within(chips).getByText('This page')).toBeInTheDocument()
    expect(await within(chips).findByText('2026')).toBeInTheDocument()
    expect(within(chips).getByText('GRI')).toBeInTheDocument()

    await userEvent.click(within(chips).getByRole('button', { name: 'Remove 2026' }))
    await userEvent.click(within(chips).getByRole('button', { name: 'Remove GRI' }))
    await ask('What changed?')
    await waitFor(() => expect(bodies).toHaveLength(1))
    expect(bodies[0]?.context).toEqual({ route: '/workflow/review', scope: 'page' })
  })

  it('asks across all data when that scope is chosen; "This report" needs a report', async () => {
    mockAvailability(AVAILABLE)
    const bodies = mockAsk(() => sseResponse(runEvents()))
    renderPanel()
    await question()
    expect(screen.getByRole('radio', { name: 'This report' })).toBeDisabled()
    await userEvent.click(screen.getByRole('radio', { name: 'All data' }))
    await ask('What changed?')
    await waitFor(() => expect(bodies).toHaveLength(1))
    expect(bodies[0]?.context).toMatchObject({ scope: 'all' })
  })

  it('sends the report id and offers the report scope inside a report', async () => {
    mockAvailability(AVAILABLE)
    const bodies = mockAsk(() => sseResponse(runEvents()))
    const reportId = '22222222-2222-4222-8222-222222222222'
    renderPanel({ route: `/reports/${reportId}` })
    await question()
    await userEvent.click(screen.getByRole('radio', { name: 'This report' }))
    await ask('Which sections are open?')
    await waitFor(() => expect(bodies).toHaveLength(1))
    expect(bodies[0]?.context).toMatchObject({ scope: 'report', reportId })
  })

  it('asks a question handed over from the palette, once', async () => {
    mockAvailability(AVAILABLE)
    const bodies = mockAsk(() => sseResponse(runEvents()))
    renderPanel({ prompt: { text: 'Which disclosures are overdue?', scope: 'all', nonce: 9001 } })
    expect(await screen.findByRole('heading', { name: 'Which disclosures are overdue?' })).toBeInTheDocument()
    await waitFor(() => expect(bodies).toHaveLength(1))
    expect(bodies[0]?.context).toMatchObject({ scope: 'all' })
    await screen.findByTestId('ai-label')
    expect(bodies).toHaveLength(1)
  })

  it('offers starter questions on an empty conversation and focuses the field', async () => {
    mockAvailability(AVAILABLE)
    const bodies = mockAsk(() => sseResponse(runEvents()))
    renderPanel()
    expect(await question()).toHaveFocus()
    await userEvent.click(screen.getByRole('button', { name: 'What is waiting for my review?' }))
    await waitFor(() => expect(bodies).toHaveLength(1))
  })

  it('Escape closes the column; "New conversation" clears it', async () => {
    mockAvailability(AVAILABLE)
    mockAsk(() => sseResponse(runEvents()))
    const { onClose } = renderPanel()
    await ask('What were Scope 1 emissions?')
    await screen.findByTestId('ai-label')
    await userEvent.click(screen.getByRole('button', { name: 'New conversation' }))
    expect(screen.queryByTestId('ai-label')).not.toBeInTheDocument()
    expect(screen.getByText('Ask about your reporting data')).toBeInTheDocument()
    await userEvent.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('keeps the conversation for the session, in memory only', async () => {
    mockAvailability(AVAILABLE)
    mockAsk(() => sseResponse(runEvents()))
    const first = render(
      <MemoryRouter>
        <TestProviders>
          <AssistantPanel prompt={null} onClose={() => {}} />
        </TestProviders>
      </MemoryRouter>,
    )
    await ask('What were Scope 1 emissions?')
    await screen.findByTestId('ai-label')
    first.unmount()
    renderPanel()
    expect(await screen.findByText(/Scope 1 emissions were 1,284.6 tCO₂e in 2026/)).toBeInTheDocument()
    const stored = Object.keys(localStorage)
      .map((k) => localStorage.getItem(k) ?? '')
      .join(' ')
    expect(stored).not.toContain('Scope 1 emissions')
    const session = Object.keys(sessionStorage)
      .map((k) => sessionStorage.getItem(k) ?? '')
      .join(' ')
    expect(session).not.toContain('Scope 1 emissions')
  })
})
