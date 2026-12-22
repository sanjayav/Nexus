/**
 * The assistant's conversation reducer (src/features/assistant/conversation.ts):
 * how stream events become an answer, and what is sent back as history.
 */
import { describe, expect, it } from 'vitest'
import {
  EMPTY_CONVERSATION,
  conversationReducer,
  isStreaming,
  messagesFor,
  type AssistantTurn,
  type Conversation,
  type ConversationAction,
} from '../../features/assistant/conversation'
import { CITE_EVIDENCE, CITE_SCOPE1, LABEL, result, runEvents } from '../aiFixtures'

const play = (actions: ConversationAction[], from: Conversation = EMPTY_CONVERSATION) =>
  actions.reduce(conversationReducer, from)
const answer = (c: Conversation) => c.turns.at(-1) as AssistantTurn

describe('conversationReducer', () => {
  const asked = play([{ type: 'ask', id: 't1', text: 'What were Scope 1 emissions?' }])

  it('opens a question and a streaming answer', () => {
    expect(asked.turns.map((t) => t.role)).toEqual(['user', 'assistant'])
    expect(isStreaming(asked)).toBe(true)
  })

  it('builds the answer from the stream and finishes on `done`', () => {
    const events = runEvents()
    const mid = play(
      events.slice(0, 5).map((event) => ({ type: 'event', event })),
      asked,
    )
    expect(answer(mid)).toMatchObject({ status: 'streaming', label: LABEL })
    expect(answer(mid).steps).toEqual([expect.objectContaining({ id: 's1', status: 'done', summary: '12 values' })])
    expect(answer(mid).text.length).toBeGreaterThan(0)

    const done = play(
      events.slice(5).map((event) => ({ type: 'event', event })),
      mid,
    )
    expect(isStreaming(done)).toBe(false)
    expect(answer(done)).toMatchObject({ status: 'done', stopReason: 'complete', text: result().text })
    expect(answer(done).citations.map((c) => c.key)).toEqual(['c1', 'c2'])
    expect(answer(done).followUps).toHaveLength(2)
    expect(answer(done).actions).toHaveLength(1)
  })

  it('discards interim text on `reset`', () => {
    const c = play(
      [
        { type: 'event', event: { event: 'text', data: { delta: 'Let me check' } } },
        { type: 'event', event: { event: 'reset', data: {} } },
        { type: 'event', event: { event: 'text', data: { delta: 'Scope 1 was 12.' } } },
      ],
      asked,
    )
    expect(answer(c).text).toBe('Scope 1 was 12.')
  })

  it('adds citations as they become citable, keyed once', () => {
    const c = play(
      [
        { type: 'event', event: { event: 'citations', data: { citations: [CITE_SCOPE1] } } },
        { type: 'event', event: { event: 'citations', data: { citations: [CITE_SCOPE1, CITE_EVIDENCE] } } },
      ],
      asked,
    )
    expect(answer(c).citations.map((x) => x.key)).toEqual(['c1', 'c2'])
  })

  it('keeps the partial text and the error when the run fails in the stream', () => {
    const error = { code: 'ai_provider_failed', message: 'The model did not answer.', retryable: true }
    const c = play(
      [
        { type: 'event', event: { event: 'text', data: { delta: 'Scope 1 was' } } },
        { type: 'event', event: { event: 'error', data: error } },
        {
          type: 'event',
          event: { event: 'done', data: result({ text: '', stopReason: 'error', citations: [], error }) },
        },
      ],
      asked,
    )
    expect(answer(c)).toMatchObject({ status: 'error', text: 'Scope 1 was', error })
  })

  it('marks a transport failure and a stop, and ignores events after either', () => {
    const failed = play(
      [{ type: 'fail', error: { code: 'rate_limited', message: 'Slow down', retryable: true, retryAfter: 20 } }],
      asked,
    )
    expect(answer(failed)).toMatchObject({ status: 'error', error: { code: 'rate_limited', retryAfter: 20 } })
    const stopped = play([{ type: 'stop' }], asked)
    expect(answer(stopped).status).toBe('stopped')
    const late = play([{ type: 'event', event: { event: 'text', data: { delta: 'late' } } }], stopped)
    expect(answer(late).text).toBe('')
  })

  it('drops the unanswered exchange when the server refuses to run', () => {
    expect(play([{ type: 'drop' }], asked)).toEqual(EMPTY_CONVERSATION)
    expect(play([{ type: 'reset' }], asked)).toEqual(EMPTY_CONVERSATION)
  })
})

describe('messagesFor', () => {
  const exchange = (n: number, text = `answer ${n}`): Conversation['turns'] => [
    { id: `${n}q`, role: 'user', text: `question ${n}` },
    { ...answerTurn(n), text },
  ]
  const answerTurn = (n: number): AssistantTurn => ({
    id: `${n}a`,
    role: 'assistant',
    status: 'done',
    text: '',
    citations: [],
    steps: [],
    actions: [],
    followUps: [],
    stopReason: 'complete',
    unverified: [],
    label: LABEL,
    error: null,
  })

  it('sends answered exchanges then the question, roles alternating', () => {
    const turns = [...exchange(1), ...exchange(2, ''), ...exchange(3)]
    expect(messagesFor(turns, 'next')).toEqual([
      { role: 'user', content: 'question 1' },
      { role: 'assistant', content: 'answer 1' },
      { role: 'user', content: 'question 3' },
      { role: 'assistant', content: 'answer 3' },
      { role: 'user', content: 'next' },
    ])
  })

  it('stays within the server limits: 24 messages, 4000 characters each', () => {
    const turns = Array.from({ length: 20 }, (_, i) => exchange(i)).flat()
    const messages = messagesFor(turns, 'x'.repeat(5000))
    expect(messages).toHaveLength(23)
    expect(messages[0]?.role).toBe('user')
    expect(messages.at(-1)).toEqual({ role: 'user', content: 'x'.repeat(4000) })
    expect(messages.at(-2)).toEqual({ role: 'assistant', content: 'answer 19' })
  })
})
