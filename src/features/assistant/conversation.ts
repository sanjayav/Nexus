/**
 * The assistant's conversation as plain data: turns, and a reducer that
 * applies what the transport reports (lib/api/aiStream). No React, no
 * network: everything here is tested as functions.
 */
import {
  AI_ASSISTANT_MAX_MESSAGE_CHARS,
  AI_ASSISTANT_MAX_MESSAGES,
  type AiStopReason,
} from '../../../shared/contracts/ai'
import type {
  AiAction,
  AiAssistantMessage,
  AiCitation,
  AiLabelFields,
  AiToolStep,
  AiUnverifiedNumeral,
} from '../../lib/api/ai'
import type { AiStreamEvent } from '../../lib/api/aiStream'

export interface TurnError {
  code: string
  message: string
  retryable: boolean
  /** Seconds until the limit lifts, when the server said. */
  retryAfter?: number
}

export interface UserTurn {
  id: string
  role: 'user'
  text: string
}

export interface AssistantTurn {
  id: string
  role: 'assistant'
  /** `streaming` until the run ends; `stopped` when the user stopped it. */
  status: 'streaming' | 'done' | 'stopped' | 'error'
  text: string
  /** While streaming: every source that became citable. When done: the sources the text refers to. */
  citations: AiCitation[]
  steps: AiToolStep[]
  actions: AiAction[]
  followUps: string[]
  stopReason: AiStopReason | null
  unverified: AiUnverifiedNumeral[]
  /** The statutory label fields from the `start` event. */
  label: AiLabelFields | null
  error: TurnError | null
}

export type Turn = UserTurn | AssistantTurn

export interface Conversation {
  turns: Turn[]
}

export const EMPTY_CONVERSATION: Conversation = { turns: [] }

export type ConversationAction =
  | { type: 'ask'; id: string; text: string }
  | { type: 'event'; event: AiStreamEvent }
  | { type: 'fail'; error: TurnError }
  | { type: 'stop' }
  /** Remove the last question and its (unanswered) answer: the server refused before running. */
  | { type: 'drop' }
  | { type: 'reset' }

const blankAnswer = (id: string): AssistantTurn => ({
  id,
  role: 'assistant',
  status: 'streaming',
  text: '',
  citations: [],
  steps: [],
  actions: [],
  followUps: [],
  stopReason: null,
  unverified: [],
  label: null,
  error: null,
})

function mergeCitations(a: readonly AiCitation[], b: readonly AiCitation[]): AiCitation[] {
  const byKey = new Map(a.map((c) => [c.key, c]))
  for (const c of b) byKey.set(c.key, c)
  return [...byKey.values()]
}

function applyEvent(turn: AssistantTurn, e: AiStreamEvent): AssistantTurn {
  switch (e.event) {
    case 'start': {
      const { ai_generated, ai_label, ai_provider, ai_model, locale } = e.data
      return { ...turn, label: { ai_generated, ai_label, ai_provider, ai_model, locale } }
    }
    case 'tool': {
      const at = turn.steps.findIndex((s) => s.id === e.data.id)
      const steps = at === -1 ? [...turn.steps, e.data] : turn.steps.map((s, i) => (i === at ? e.data : s))
      return { ...turn, steps }
    }
    case 'citations':
      return { ...turn, citations: mergeCitations(turn.citations, e.data.citations) }
    case 'text':
      return { ...turn, text: turn.text + e.data.delta }
    case 'reset':
      return { ...turn, text: '' }
    case 'actions':
      return { ...turn, actions: e.data.actions }
    case 'usage':
      return turn
    case 'error':
      return { ...turn, error: e.data }
    case 'done': {
      const d = e.data
      const failed = d.stopReason === 'error'
      return {
        ...turn,
        status: failed ? 'error' : 'done',
        // `done` is the complete answer; a failed run keeps whatever text had arrived.
        text: failed && !d.text ? turn.text : d.text,
        citations: mergeCitations(turn.citations, d.citations),
        steps: d.steps.length > 0 ? d.steps : turn.steps,
        actions: d.actions,
        followUps: d.followUps.slice(0, 3),
        stopReason: d.stopReason,
        unverified: d.numerals.unverified,
        error: d.error ?? (failed ? turn.error : null),
      }
    }
  }
}

/** Apply `fn` to the answer in progress, if there is one. */
function withStreaming(state: Conversation, fn: (t: AssistantTurn) => AssistantTurn): Conversation {
  const last = state.turns.at(-1)
  if (!last || last.role !== 'assistant' || last.status !== 'streaming') return state
  return { turns: [...state.turns.slice(0, -1), fn(last)] }
}

export function conversationReducer(state: Conversation, action: ConversationAction): Conversation {
  switch (action.type) {
    case 'ask':
      return {
        turns: [
          ...state.turns,
          { id: `${action.id}-q`, role: 'user', text: action.text },
          blankAnswer(`${action.id}-a`),
        ],
      }
    case 'event':
      return withStreaming(state, (t) => applyEvent(t, action.event))
    case 'fail':
      return withStreaming(state, (t) => ({ ...t, status: 'error', stopReason: 'error', error: action.error }))
    case 'stop':
      return withStreaming(state, (t) => ({ ...t, status: 'stopped' }))
    case 'drop': {
      const last = state.turns.at(-1)
      if (!last || last.role !== 'assistant') return state
      return { turns: state.turns.slice(0, -2) }
    }
    case 'reset':
      return EMPTY_CONVERSATION
  }
}

/** True while an answer is arriving. */
export function isStreaming(state: Conversation): boolean {
  const last = state.turns.at(-1)
  return last?.role === 'assistant' && last.status === 'streaming'
}

/**
 * The messages to send for a new question: earlier exchanges that produced
 * an answer, then the question. Exchanges that failed or were stopped before
 * any text are left out, so roles always alternate; the list is cut to the
 * server's limits from the oldest end.
 */
export function messagesFor(turns: readonly Turn[], question: string): AiAssistantMessage[] {
  const clip = (s: string) => s.slice(0, AI_ASSISTANT_MAX_MESSAGE_CHARS)
  const history: AiAssistantMessage[] = []
  for (let i = 0; i + 1 < turns.length; i += 2) {
    const q = turns.at(i)
    const a = turns.at(i + 1)
    if (q?.role !== 'user' || a?.role !== 'assistant' || !a.text.trim()) continue
    history.push({ role: 'user', content: clip(q.text) }, { role: 'assistant', content: clip(a.text) })
  }
  const room = AI_ASSISTANT_MAX_MESSAGES - 1
  const kept = history.slice(-(room - (room % 2)))
  return [...kept, { role: 'user', content: clip(question) }]
}
