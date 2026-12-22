/**
 * AI drafting inside a narrative answer (src/components/value-entry/NarrativeAi
 * with src/components/ai/ProposalReview): the selection menu and "Draft with
 * AI", proposals as hunks with per-hunk and bulk decisions, citation chips,
 * numerals the server flagged, the AI label on accepted text, and the states
 * in which AI cannot be triggered. /api/ai/draft is mocked.
 */
import { useState } from 'react'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { server } from '../server'
import { TestProviders } from '../providers'
import NarrativeAi, { type TextRange } from '../../components/value-entry/NarrativeAi'
import type { ValueEntryState } from '../../components/value-entry/useValueEntry'
import type { AiAvailability, AiDraftResponse } from '../../lib/api/ai'
import { AVAILABLE, draftResponse, signIn, unavailable } from '../aiFixtures'

const QUESTION_ID = '33333333-3333-4333-8333-333333333333'
const ENTITY_ID = '44444444-4444-4444-8444-444444444444'

function mockAi(availability: AiAvailability, draft?: (body: Record<string, unknown>) => AiDraftResponse | Response) {
  const bodies: Array<Record<string, unknown>> = []
  server.use(
    http.get('/api/ai/assistant', () => HttpResponse.json(availability)),
    http.post('/api/ai/draft', async ({ request }) => {
      const body = (await request.json()) as Record<string, unknown>
      bodies.push(body)
      const out = draft ? draft(body) : draftResponse()
      return out instanceof Response ? out : HttpResponse.json(out)
    }),
  )
  return bodies
}

const plainDraft = (text: string, over: Partial<AiDraftResponse> = {}): AiDraftResponse => ({
  ...draftResponse(),
  text,
  segments: [{ t: 'text', text }],
  citations: [],
  ...over,
})

/** The narrative field as the entry form mounts it, with just the state NarrativeAi uses. */
function Field({
  initial = '',
  locked = false,
  selection = null,
}: {
  initial?: string
  locked?: boolean
  selection?: TextRange | null
}) {
  const [body, setBody] = useState(initial)
  const [comment, setComment] = useState('')
  const entry = {
    locked,
    body,
    comment,
    setBody,
    setComment,
    question: { id: QUESTION_ID, line_item: 'Management approach to emissions' },
    assignment: { entityId: ENTITY_ID },
  } as unknown as ValueEntryState
  return (
    <>
      <NarrativeAi entry={entry} selection={selection}>
        <textarea aria-label="Answer" value={body} onChange={(e) => setBody(e.target.value)} readOnly={locked} />
      </NarrativeAi>
      <output aria-label="Note">{comment}</output>
    </>
  )
}

const renderField = (props: Parameters<typeof Field>[0] = {}) =>
  render(
    <MemoryRouter>
      <TestProviders>
        <Field {...props} />
      </TestProviders>
    </MemoryRouter>,
  )

const answer = () => screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Answer' })

beforeEach(() => signIn())

describe('Draft with AI (empty answer)', () => {
  it('drafts from the disclosure, shows citation chips, and inserts accepted text with the AI label', async () => {
    const bodies = mockAi(AVAILABLE)
    renderField()
    await userEvent.click(await screen.findByRole('button', { name: 'Draft with AI' }))
    const proposal = await screen.findByTestId('ai-proposal')
    expect(bodies[0]).toEqual({ action: 'draft', questionnaireItemId: QUESTION_ID, entityId: ENTITY_ID })
    // The proposal is labelled and its cited figure carries a numbered source chip.
    expect(within(proposal).getByTestId('ai-label')).toHaveTextContent('AI-generated')
    expect(within(proposal).getByText('1,284.6 tCO₂e')).toBeInTheDocument()
    expect(within(proposal).getByRole('link', { name: /^Source 1: GRI 305-1/ })).toHaveAttribute(
      'href',
      '/data/entry/q-305-1?assignment=a-1',
    )
    // Nothing is in the answer until the user accepts.
    expect(screen.queryByRole('textbox', { name: 'Answer' })).not.toBeInTheDocument()
    await userEvent.click(within(proposal).getByRole('button', { name: 'Accept change 1' }))
    expect(answer()).toHaveValue('Scope 1 emissions were 1,284.6 tCO₂e in 2026.')
    // The label stays with the field and travels in the note.
    expect(screen.getByTestId('ai-label')).toHaveTextContent('AI-generated')
    expect(screen.getByRole('status', { name: 'Note' })).toHaveTextContent('Contains AI-generated text (AI-generated).')
  })

  it('leaves the answer empty when the draft is rejected', async () => {
    mockAi(AVAILABLE)
    renderField()
    await userEvent.click(await screen.findByRole('button', { name: 'Draft with AI' }))
    await screen.findByTestId('ai-proposal')
    await userEvent.click(screen.getByRole('button', { name: 'Reject all' }))
    expect(answer()).toHaveValue('')
    expect(screen.queryByTestId('ai-label')).not.toBeInTheDocument()
    expect(screen.getByRole('status', { name: 'Note' })).toBeEmptyDOMElement()
  })
})

describe('Selection menu and hunks', () => {
  const original = 'We cut emissions this year. Our teams worked hard on many projects.'
  const proposed = 'We reduced emissions this year. Our teams worked hard on several projects.'

  it('offers the prompt field and the five presets, and sends the selection', async () => {
    const bodies = mockAi(AVAILABLE, () => plainDraft('We reduced emissions this year.', { action: 'formal' }))
    const selected = { start: 0, end: 27 }
    renderField({ initial: original, selection: selected })
    expect(await screen.findByText('Selection · 27 characters')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Edit with AI' }))
    const menu = screen.getByRole('dialog', { name: 'Edit with AI' })
    expect(within(menu).getByRole('textbox', { name: 'Instruction' })).toHaveFocus()
    for (const name of ['Rewrite', 'Shorten', 'Expand', 'More formal', 'Translate'])
      expect(within(menu).getByRole('button', { name })).toBeInTheDocument()

    await userEvent.type(within(menu).getByRole('textbox', { name: 'Instruction' }), 'keep it short')
    await userEvent.click(within(menu).getByRole('button', { name: 'More formal' }))
    await screen.findByTestId('ai-proposal')
    expect(bodies[0]).toEqual({
      action: 'formal',
      selection: 'We cut emissions this year.',
      instruction: 'keep it short',
      questionnaireItemId: QUESTION_ID,
      entityId: ENTITY_ID,
    })
    // Only the selected sentence is replaced; the rest of the answer is untouched.
    await userEvent.click(screen.getByRole('button', { name: 'Accept all' }))
    expect(answer()).toHaveValue('We reduced emissions this year. Our teams worked hard on many projects.')
  })

  it('Enter in the prompt field rewrites with that instruction', async () => {
    const bodies = mockAi(AVAILABLE, () => plainDraft(proposed, { action: 'rewrite' }))
    renderField({ initial: original })
    expect(await screen.findByText('Whole answer')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Edit with AI' }))
    await userEvent.type(screen.getByRole('textbox', { name: 'Instruction' }), 'use precise verbs{Enter}')
    await waitFor(() => expect(bodies).toHaveLength(1))
    expect(bodies[0]).toMatchObject({ action: 'rewrite', selection: original, instruction: 'use precise verbs' })
  })

  it('shows removed and added text per hunk and applies each decision on its own', async () => {
    mockAi(AVAILABLE, () => plainDraft(proposed, { action: 'rewrite' }))
    renderField({ initial: original })
    await userEvent.click(await screen.findByRole('button', { name: 'Edit with AI' }))
    await userEvent.click(screen.getByRole('button', { name: 'Rewrite' }))
    const proposal = await screen.findByTestId('ai-proposal')

    const hunks = proposal.querySelectorAll('[data-hunk][data-state="pending"]')
    expect(hunks).toHaveLength(2)
    // Removed text is struck through and named; added text is marked as AI and named. Not colour alone.
    const removed = hunks[0].querySelector('del')!
    expect(removed).toHaveTextContent('Removed: cut')
    expect(removed.className).toContain('line-through')
    const added = hunks[0].querySelector('ins')!
    expect(added).toHaveTextContent('Added: reduced')
    expect(added.className).toContain('ai-mark-inline')
    expect(within(proposal).getByRole('toolbar', { name: 'Review the proposal' })).toHaveTextContent('1 of 2')

    await userEvent.click(within(proposal).getByRole('button', { name: 'Accept change 1' }))
    expect(within(proposal).getByRole('toolbar')).toHaveTextContent('2 of 2')
    // Focus moves to the next undecided hunk.
    await waitFor(() => expect(within(proposal).getByRole('button', { name: 'Accept change 2' })).toHaveFocus())
    await userEvent.click(within(proposal).getByRole('button', { name: 'Reject change 2' }))
    expect(answer()).toHaveValue('We reduced emissions this year. Our teams worked hard on many projects.')
    expect(screen.getByTestId('ai-label')).toBeInTheDocument()
  })

  it('"Reject all" keeps the original text and adds no label', async () => {
    mockAi(AVAILABLE, () => plainDraft(proposed, { action: 'rewrite' }))
    renderField({ initial: original })
    await userEvent.click(await screen.findByRole('button', { name: 'Edit with AI' }))
    await userEvent.click(screen.getByRole('button', { name: 'Rewrite' }))
    await screen.findByTestId('ai-proposal')
    await userEvent.click(screen.getByRole('button', { name: 'Reject all' }))
    expect(answer()).toHaveValue(original)
    expect(screen.queryByTestId('ai-label')).not.toBeInTheDocument()
  })
})

describe('Numerals the server could not match', () => {
  const text = 'Safe paragraph.\n\nEmissions fell 12.5% on the year.'
  const flaggedDraft = () =>
    plainDraft(text, { numerals: { verified: false, unverified: [{ text: '12.5%', start: 32, end: 37 }] } })

  it('calls the numeral out, keeps it out of "Accept all", and needs an explicit acceptance', async () => {
    expect(text.slice(32, 37)).toBe('12.5%')
    mockAi(AVAILABLE, flaggedDraft)
    renderField()
    await userEvent.click(await screen.findByRole('button', { name: 'Draft with AI' }))
    const proposal = await screen.findByTestId('ai-proposal')
    expect(proposal.querySelector('[data-flagged-numeral]')).toHaveTextContent('12.5%')
    expect(within(proposal).getByTestId('ai-flagged-hunk')).toHaveTextContent('12.5% matches no approved value')
    expect(within(proposal).getByRole('toolbar')).toHaveTextContent('1 needs checking')

    await userEvent.click(within(proposal).getByRole('button', { name: 'Accept all' }))
    // The clean paragraph is accepted; the flagged one is still waiting, so nothing was written yet.
    expect(screen.queryByRole('textbox', { name: 'Answer' })).not.toBeInTheDocument()
    expect(proposal.querySelectorAll('[data-state="accepted"]')).toHaveLength(1)
    expect(proposal.querySelector('[data-state="pending"]')).toHaveAttribute('data-flagged', 'true')
    expect(within(proposal).getByRole('button', { name: 'Accept all' })).toBeDisabled()

    await userEvent.click(within(proposal).getByRole('button', { name: 'I checked the figure: accept change 2' }))
    expect(answer()).toHaveValue(text)
  })

  it('rejecting the flagged hunk leaves the numeral out', async () => {
    mockAi(AVAILABLE, flaggedDraft)
    renderField()
    await userEvent.click(await screen.findByRole('button', { name: 'Draft with AI' }))
    const proposal = await screen.findByTestId('ai-proposal')
    await userEvent.click(within(proposal).getByRole('button', { name: 'Accept all' }))
    await userEvent.click(within(proposal).getByRole('button', { name: 'Reject change 2' }))
    expect(answer().value).not.toContain('12.5%')
    expect(answer().value.trim()).toBe('Safe paragraph.')
  })
})

describe('When AI cannot be triggered', () => {
  it.each([
    ['AI off', unavailable('ai_disabled')],
    ['not configured', unavailable('ai_not_configured')],
    ['expired trial', unavailable('trial_expired')],
    ['public demo', unavailable('demo_read_only', true)],
    ['public demo with the read-only assistant enabled', { ...AVAILABLE, demo: true }],
  ])('offers nothing: %s', async (_name, availability) => {
    let asked = false
    server.use(
      http.get('/api/ai/assistant', () => {
        asked = true
        return HttpResponse.json(availability)
      }),
    )
    renderField({ initial: 'Some text.' })
    await waitFor(() => expect(asked).toBe(true))
    await waitFor(() => expect(screen.queryByTestId('narrative-ai')).not.toBeInTheDocument())
    expect(screen.queryByRole('button', { name: /AI/ })).not.toBeInTheDocument()
    expect(answer()).toHaveValue('Some text.')
  })

  it('offers nothing on a locked (read-only) answer and does not ask the server', async () => {
    let asked = false
    server.use(
      http.get('/api/ai/assistant', () => {
        asked = true
        return HttpResponse.json(AVAILABLE)
      }),
    )
    renderField({ initial: 'Submitted text.', locked: true })
    await new Promise((r) => setTimeout(r, 50))
    expect(asked).toBe(false)
    expect(screen.queryByTestId('narrative-ai')).not.toBeInTheDocument()
  })

  it('hides the controls when a draft is refused, and shows other failures inline', async () => {
    let refuse = false
    mockAi(AVAILABLE, () =>
      refuse
        ? HttpResponse.json({ error: 'off', code: 'ai_disabled' }, { status: 403 })
        : HttpResponse.json({ error: 'The model did not answer.', code: 'ai_provider_failed' }, { status: 502 }),
    )
    renderField()
    await userEvent.click(await screen.findByRole('button', { name: 'Draft with AI' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('The model did not answer.')
    refuse = true
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(screen.queryByTestId('narrative-ai')).not.toBeInTheDocument())
  })
})
