/**
 * Fixtures for AI tests: mocked /api/ai responses and a server-sent-event
 * body. Nothing here calls a model.
 */
import { HttpResponse } from 'msw'
import type {
  AiAssistantResult,
  AiAvailability,
  AiCitation,
  AiDraftResponse,
  AiLabelFields,
  AiStreamEvent,
} from '../../shared/contracts/ai'
import { setToken } from '../lib/session'

export const LABEL: AiLabelFields = {
  ai_generated: true,
  ai_label: 'AI-generated',
  ai_provider: 'anthropic',
  ai_model: 'model-test',
  locale: 'en',
}

export const AVAILABLE: AiAvailability = {
  available: true,
  reason: null,
  demo: false,
  provider: 'anthropic',
  model: 'model-test',
  supports: { pdf: true, images: true, streaming: true },
  budgetRemaining: 100_000,
  locale: 'en',
  ai_label: 'AI-generated',
}

export const unavailable = (reason: NonNullable<AiAvailability['reason']>, demo = false): AiAvailability => ({
  ...AVAILABLE,
  available: false,
  reason,
  demo,
  provider: null,
  model: null,
  budgetRemaining: null,
})

export const CITE_SCOPE1: AiCitation = {
  key: 'c1',
  kind: 'value',
  id: 'ap-1',
  label: 'GRI 305-1 Scope 1 (Shanghai site)',
  href: '/data/entry/q-305-1?assignment=a-1',
  value: '1284.6',
  unit: 'tCO₂e',
  year: 2026,
}
export const CITE_EVIDENCE: AiCitation = {
  key: 'c2',
  kind: 'evidence',
  id: 'ev-9',
  label: 'gas-invoice-q4.pdf',
  href: '/data/evidence?file=ev-9',
}

export function result(over: Partial<AiAssistantResult> = {}): AiAssistantResult {
  return {
    text: 'Scope 1 emissions were 1,284.6 tCO₂e in 2026 [c1], supported by the gas invoice [c2].',
    citations: [CITE_SCOPE1, CITE_EVIDENCE],
    actions: [
      { id: 'act-1', label: 'Review the Scope 1 submission', href: '/workflow/review?item=a-1', kind: 'review' },
    ],
    followUps: ['How does that compare with 2025?', 'Which sites contribute most?'],
    steps: [
      {
        id: 's1',
        name: 'list_approved_values',
        status: 'done',
        title: 'Reading approved values',
        summary: '12 values',
      },
    ],
    stopReason: 'complete',
    numerals: { verified: true, unverified: [] },
    usage: { tokensIn: 900, tokensOut: 120, cached: 0 },
    ...over,
  }
}

/** The events of one complete run, as the server would stream them. */
export function runEvents(r: AiAssistantResult = result()): AiStreamEvent[] {
  const half = Math.ceil(r.text.length / 2)
  return [
    { event: 'start', data: { v: 1, requestId: 'req-1', ...LABEL } },
    {
      event: 'tool',
      data: { id: 's1', name: 'list_approved_values', status: 'running', title: 'Reading approved values' },
    },
    {
      event: 'tool',
      data: {
        id: 's1',
        name: 'list_approved_values',
        status: 'done',
        title: 'Reading approved values',
        summary: '12 values',
      },
    },
    { event: 'citations', data: { citations: r.citations } },
    { event: 'text', data: { delta: r.text.slice(0, half) } },
    { event: 'text', data: { delta: r.text.slice(half) } },
    { event: 'actions', data: { actions: r.actions } },
    { event: 'usage', data: r.usage },
    { event: 'done', data: r },
  ]
}

export const wire = (events: readonly AiStreamEvent[]) =>
  events.map((e) => `event: ${e.event}\ndata: ${JSON.stringify(e.data)}\n\n`).join('')

/** A `text/event-stream` response. `chunkSize` splits the body mid-line, as the network does. */
export function sseResponse(events: readonly AiStreamEvent[], chunkSize = 37): Response {
  const bytes = new TextEncoder().encode(`: ping\n\n${wire(events)}`)
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (let i = 0; i < bytes.length; i += chunkSize) controller.enqueue(bytes.slice(i, i + chunkSize))
      controller.close()
    },
  })
  return new HttpResponse(stream, { headers: { 'Content-Type': 'text/event-stream; charset=utf-8' } })
}

/**
 * An event stream the test drives by hand: `push` sends events, `end` closes
 * it. For asserting what the screen shows while an answer is arriving.
 */
export function liveStream() {
  let controller!: ReadableStreamDefaultController<Uint8Array>
  const stream = new ReadableStream<Uint8Array>({
    start(c) {
      controller = c
    },
  })
  const encoder = new TextEncoder()
  return {
    response: new HttpResponse(stream, { headers: { 'Content-Type': 'text/event-stream' } }) as Response,
    push: (...events: AiStreamEvent[]) => controller.enqueue(encoder.encode(wire(events))),
    end: () => controller.close(),
  }
}

export function draftResponse(over: Partial<AiDraftResponse> = {}): AiDraftResponse {
  const segments: AiDraftResponse['segments'] = [
    { t: 'text', text: 'Scope 1 emissions were ' },
    { t: 'cite', key: 'v1', text: '1,284.6 tCO₂e' },
    { t: 'text', text: ' in 2026.' },
  ]
  return {
    ...LABEL,
    draftId: '11111111-1111-4111-8111-111111111111',
    action: 'draft',
    text: segments.map((s) => s.text).join(''),
    segments,
    citations: [{ ...CITE_SCOPE1, key: 'v1', assignmentId: 'a-1' }],
    numerals: { verified: true, unverified: [] },
    grounding: { reportingYear: 2026, sources: 4 },
    usage: { tokensIn: 1200, tokensOut: 340, cached: 0 },
    ...over,
  }
}

/** Sign a test user in (the session store the AuthProvider reads). */
export function signIn(permissions: string[] = ['admin.org', 'dashboard.view'], extra: Record<string, unknown> = {}) {
  setToken('test-token')
  localStorage.setItem(
    'aeiforo_auth_user',
    JSON.stringify({
      id: 'u-test',
      email: 'test@example.com',
      name: 'Test User',
      role: 'SO',
      tenantId: 'o1',
      roles: ['admin'],
      roleNames: ['Admin'],
      permissions,
      homeRoute: '/',
      isPlatformOperator: false,
      ...extra,
    }),
  )
}
