import { useCallback, useEffect, useReducer, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import type { AiPageContext } from '../../lib/api/ai'
import { askAssistant } from '../../lib/api/aiStream'
import { ApiError } from '../../lib/http/client'
import { gateReasonOf, type AiGateReason } from '../../components/ai/availability'
import {
  EMPTY_CONVERSATION,
  conversationReducer,
  isStreaming,
  messagesFor,
  type Conversation,
  type TurnError,
} from './conversation'

/**
 * The conversation of this browser session, kept in memory only so closing
 * and reopening the assistant column does not lose it. Nothing is written to
 * storage: it holds workspace data. It belongs to one signed-in person and is
 * dropped when someone else signs in.
 */
const memory: { owner: string | null; conversation: Conversation } = { owner: null, conversation: EMPTY_CONVERSATION }

/** For tests: forget the remembered conversation. */
export function forgetConversation() {
  memory.owner = null
  memory.conversation = EMPTY_CONVERSATION
}

function remembered(owner: string): Conversation {
  if (memory.owner !== owner) return EMPTY_CONVERSATION
  // An answer that was arriving when the column closed was stopped with it.
  return {
    turns: memory.conversation.turns.map((t) =>
      t.role === 'assistant' && t.status === 'streaming' ? { ...t, status: 'stopped' } : t,
    ),
  }
}

let counter = 0

export function useConversation(owner: string, onGate: (reason: AiGateReason) => void) {
  const { t } = useTranslation()
  const [state, dispatch] = useReducer(conversationReducer, owner, remembered)
  const abort = useRef<AbortController | null>(null)
  const latest = useRef(state)
  latest.current = state
  const gate = useRef(onGate)
  gate.current = onGate

  useEffect(() => {
    memory.owner = owner
    memory.conversation = state
  }, [owner, state])

  // Leaving the panel stops the run on the server too.
  useEffect(() => () => abort.current?.abort(), [])

  const ask = useCallback(
    (question: string, context?: AiPageContext) => {
      const text = question.trim()
      if (!text || isStreaming(latest.current)) return
      const messages = messagesFor(latest.current.turns, text)
      const ctrl = new AbortController()
      abort.current = ctrl
      dispatch({ type: 'ask', id: `t${Date.now()}-${counter++}`, text })
      askAssistant(
        { messages, context },
        { signal: ctrl.signal, onEvent: (event) => !ctrl.signal.aborted && dispatch({ type: 'event', event }) },
      ).catch((err: unknown) => {
        if (ctrl.signal.aborted) return
        const reason = gateReasonOf(err)
        if (reason) {
          // The server is the authority on availability: show its state, not an error bubble.
          dispatch({ type: 'drop' })
          gate.current(reason)
          return
        }
        dispatch({ type: 'fail', error: toTurnError(err, t('assistant.error.generic')) })
      })
    },
    [t],
  )

  const stop = useCallback(() => {
    abort.current?.abort()
    dispatch({ type: 'stop' })
  }, [])

  const reset = useCallback(() => {
    abort.current?.abort()
    dispatch({ type: 'reset' })
  }, [])

  return { conversation: state, streaming: isStreaming(state), ask, stop, reset }
}

function toTurnError(err: unknown, fallback: string): TurnError {
  if (err instanceof ApiError) {
    const retryAfter = typeof err.details.retryAfter === 'number' ? err.details.retryAfter : undefined
    return {
      code: err.code,
      message: err.message || fallback,
      retryable: err.code !== 'ai_budget_exceeded' && !(err.isClientError && err.status !== 429),
      retryAfter,
    }
  }
  return { code: 'unknown', message: fallback, retryable: true }
}
