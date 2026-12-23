/**
 * AI drafting for the open section in the report builder
 * (src/features/reports/ai/SectionAiPanel): draft, read, insert through
 * /api/ai/insert-draft, and the states in which it will not insert.
 */
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { server } from '../server'
import { TestProviders } from '../providers'
import SectionAiPanel from '../../features/reports/ai/SectionAiPanel'
import type { ReportDetail, SectionDto } from '../../features/reports/api'
import type { AiAvailability, AiDraftResponse } from '../../lib/api/ai'
import { AVAILABLE, LABEL, draftResponse, signIn, unavailable } from '../aiFixtures'

const REPORT_ID = '77777777-7777-4777-8777-777777777777'
const SECTION_ID = '88888888-8888-4888-8888-888888888888'

const REPORT = {
  report: { id: REPORT_ID, frameworkId: 'gri', year: 2026, language: 'en', state: 'drafting' },
} as unknown as ReportDetail

const section = (over: Partial<SectionDto> = {}) =>
  ({
    id: SECTION_ID,
    number: '3',
    title: 'Climate and energy',
    revision: 5,
    can: { edit: true, submit: true, review: false, reopen: false, assign: false, accept: false },
    ...over,
  }) as unknown as SectionDto

function mock(
  availability: AiAvailability,
  opts: { draft?: AiDraftResponse; insert?: () => Response; provenance?: number } = {},
) {
  const seen = { drafts: [] as unknown[], inserts: [] as unknown[] }
  server.use(
    http.get('/api/ai/assistant', () => HttpResponse.json(availability)),
    http.post('/api/ai/draft', async ({ request }) => {
      seen.drafts.push(await request.json())
      return HttpResponse.json(opts.draft ?? draftResponse())
    }),
    http.post('/api/ai/insert-draft', async ({ request }) => {
      seen.inserts.push(await request.json())
      return opts.insert
        ? opts.insert()
        : HttpResponse.json({ ...LABEL, revision: 6, blockIds: ['ai-1'], citationIds: ['c-1'] })
    }),
    http.get('/api/ai/insert-draft', () =>
      HttpResponse.json({
        sectionId: SECTION_ID,
        ai_label: 'AI-generated',
        blocks: Array.from({ length: opts.provenance ?? 0 }, (_, i) => ({
          blockId: `ai-${i}`,
          draftId: 'd',
          action: 'draft',
          ai_provider: 'anthropic',
          ai_model: 'model-test',
          insertedAt: '2026-12-01T00:00:00Z',
          insertedByName: 'Test User',
        })),
      }),
    ),
    http.get('/api/reports', () => HttpResponse.json({})),
  )
  return seen
}

const renderPanel = (props: { section?: SectionDto | null; editing?: boolean; language?: 'en' | 'zh' } = {}) =>
  render(
    <MemoryRouter>
      <TestProviders>
        <SectionAiPanel
          d={props.language ? { ...REPORT, report: { ...REPORT.report, language: props.language } } : REPORT}
          section={props.section === undefined ? section() : props.section}
          editing={props.editing ?? false}
        />
      </TestProviders>
    </MemoryRouter>,
  )

beforeEach(() => signIn())

describe('SectionAiPanel', () => {
  it('drafts the section for the report year and inserts it with the revision the user saw', async () => {
    const seen = mock(AVAILABLE)
    renderPanel()
    await userEvent.type(await screen.findByRole('textbox', { name: 'Instruction (optional)' }), 'focus on Scope 2')
    await userEvent.click(screen.getByRole('button', { name: 'Draft with AI' }))
    const draft = await screen.findByTestId('ai-draft')
    expect(seen.drafts).toEqual([
      {
        action: 'draft',
        section: 'Climate and energy',
        framework: 'gri',
        reportingYear: 2026,
        outputLanguage: 'en',
        instruction: 'focus on Scope 2',
      },
    ])
    expect(within(draft).getByTestId('ai-label')).toHaveTextContent('AI-generated')
    expect(within(draft).getByRole('link', { name: /^Source 1:/ })).toBeInTheDocument()

    await userEvent.click(within(draft).getByRole('button', { name: 'Insert into section' }))
    await waitFor(() => expect(seen.inserts).toHaveLength(1))
    expect(seen.inserts[0]).toEqual({
      draftId: '11111111-1111-4111-8111-111111111111',
      sectionId: SECTION_ID,
      baseRevision: 5,
    })
    await waitFor(() => expect(screen.queryByTestId('ai-draft')).not.toBeInTheDocument())
  })

  it('asks for the draft in the language of the report, not of the interface', async () => {
    // The interface is English (the test locale); the report is written in Chinese.
    const seen = mock(AVAILABLE)
    renderPanel({ language: 'zh' })
    await userEvent.click(await screen.findByRole('button', { name: 'Draft with AI' }))
    await screen.findByTestId('ai-draft')
    expect(seen.drafts).toEqual([
      { action: 'draft', section: 'Climate and energy', framework: 'gri', reportingYear: 2026, outputLanguage: 'zh' },
    ])
  })

  it('Discard drops the draft without inserting', async () => {
    const seen = mock(AVAILABLE)
    renderPanel()
    await userEvent.click(await screen.findByRole('button', { name: 'Draft with AI' }))
    const draft = await screen.findByTestId('ai-draft')
    await userEvent.click(within(draft).getByRole('button', { name: 'Discard' }))
    expect(screen.queryByTestId('ai-draft')).not.toBeInTheDocument()
    expect(seen.inserts).toHaveLength(0)
  })

  it('waits for the user to finish editing before it inserts', async () => {
    mock(AVAILABLE)
    renderPanel({ editing: true })
    await userEvent.click(await screen.findByRole('button', { name: 'Draft with AI' }))
    const draft = await screen.findByTestId('ai-draft')
    expect(within(draft).getByText('Finish editing the section to insert the draft.')).toBeInTheDocument()
    expect(within(draft).getByRole('button', { name: 'Insert into section' })).toBeDisabled()
  })

  it('needs a confirmation when the draft has numerals that match no approved value', async () => {
    const text = 'Energy use fell 8.3% against the prior year.'
    mock(AVAILABLE, {
      draft: draftResponse({
        text,
        segments: [{ t: 'text', text }],
        citations: [],
        numerals: { verified: false, unverified: [{ text: '8.3%', start: 16, end: 20 }] },
      }),
    })
    renderPanel()
    await userEvent.click(await screen.findByRole('button', { name: 'Draft with AI' }))
    const draft = await screen.findByTestId('ai-draft')
    const insert = within(draft).getByRole('button', { name: 'Insert into section' })
    expect(insert).toBeDisabled()
    await userEvent.click(within(draft).getByRole('checkbox'))
    expect(insert).toBeEnabled()
  })

  it('explains a conflict when the section changed meanwhile', async () => {
    mock(AVAILABLE, {
      insert: () => HttpResponse.json({ error: 'Someone else saved this section.', code: 'conflict' }, { status: 409 }),
    })
    renderPanel()
    await userEvent.click(await screen.findByRole('button', { name: 'Draft with AI' }))
    const draft = await screen.findByTestId('ai-draft')
    await userEvent.click(within(draft).getByRole('button', { name: 'Insert into section' }))
    expect(await within(draft).findByRole('alert')).toHaveTextContent('The section changed while you were reading')
  })

  it('does not offer drafting for a section the user cannot edit', async () => {
    mock(AVAILABLE)
    renderPanel({ section: section({ can: { ...section().can, edit: false } }) })
    expect(await screen.findByText(/cannot be edited in its current state/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Draft with AI' })).not.toBeInTheDocument()
  })

  it('says which text in the section came from AI drafts', async () => {
    mock(AVAILABLE, { provenance: 2 })
    renderPanel()
    expect(await screen.findByTestId('section-ai-provenance')).toHaveTextContent(
      '2 paragraphs in this section came from AI drafts (AI-generated).',
    )
  })

  it.each([
    ['AI off', unavailable('ai_disabled'), 'AI is off for this organisation'],
    ['public demo', unavailable('demo_read_only', true), 'AI is not available in the public demo'],
    ['expired trial', unavailable('trial_expired'), 'Your free trial has ended'],
  ])('shows the reason instead of the controls: %s', async (_name, availability, title) => {
    mock(availability)
    renderPanel()
    expect(await screen.findByText(title)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Draft with AI' })).not.toBeInTheDocument()
  })
})
