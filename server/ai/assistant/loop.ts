/**
 * The assistant's tool loop (POST /api/ai/assistant).
 *
 * One run: the conversation and the page context go to the model with the
 * read-only tools; while the model asks for tools they are executed with the
 * caller's own permissions and the results sent back; the run ends when the
 * model answers in text. Provider-neutral: it only uses `provider.stream`.
 *
 * Guarantees:
 *   - at most ASSISTANT_MAX_STEPS model turns, all inside one deadline: when
 *     `signal` aborts (the request deadline of server/ai/deadline.ts, or the
 *     browser closing the stream) no further turn or tool starts and the run
 *     ends with `stopReason: 'error'`, so `done`, usage and audit are still
 *     written;
 *   - a tool input is validated against the tool's schema before anything
 *     runs; an invalid or unknown call goes back to the model as an error;
 *   - a tool the caller has no permission for answers `denied` and reads nothing;
 *   - every source gets a stable key for the run; the answer's citations are
 *     the keys the text actually uses; markers that name no source are removed;
 *   - numerals in the answer are checked against the typed facts of the tool
 *     results and the user's own messages (server/ai/numerals.ts). Earlier
 *     assistant turns come from the client and are never a source;
 *   - the events of shared/contracts/ai.ts are emitted in protocol order and
 *     the full result is returned as well (the JSON fallback).
 */
import type { SessionContext } from '../../http/context.js'
import { describeError, log } from '../../http/log.js'
import { t, type Locale } from '../../i18n/messages.js'
import type {
  AiAction,
  AiAssistantMessage,
  AiAssistantResult,
  AiCitation,
  AiPageContext,
  AiStopReason,
  AiStreamEvent,
  AiToolName,
  AiToolStep,
} from '../../../shared/contracts/ai.js'
import type { LlmMessage, LlmProvider, LlmToolCall, LlmUsage } from '../providers/types.js'
import { assistantSystemPrompt, untrusted } from '../prompts.js'
import { checkNumerals, collectFacts, type NumeralFacts } from '../numerals.js'
import { deadlineExceeded, untilAborted } from '../deadline.js'
import {
  assistantToolDefinitions,
  findTool,
  suggestNextInput,
  SUGGEST_NEXT_TOOL,
  toolAllowed,
  TOOL_RESULT_MAX_CHARS,
  type ToolRun,
} from './tools.js'

/** Model turns per run (each turn may call several tools). */
export const ASSISTANT_MAX_STEPS = 6
const ANSWER_MAX_TOKENS = 2000
const MAX_ACTIONS = 3

export interface AssistantRunInput {
  ctx: SessionContext
  provider: LlmProvider
  locale: Locale
  demo: boolean
  messages: AiAssistantMessage[]
  context?: AiPageContext
  emit(event: AiStreamEvent): void
  /** Tokens used so far in this request (the session's meter). */
  usage(): LlmUsage
  /** Ends the run: the request deadline and/or the client going away. */
  signal?: AbortSignal
}

function contextBlock(c: AiPageContext | undefined): string {
  if (!c) return ''
  const lines: string[] = []
  if (c.route) lines.push(`page: ${c.route.replace(/[^\w/:.?=&%-]/g, '').slice(0, 200)}`)
  if (c.scope)
    lines.push(`look at: ${c.scope === 'page' ? 'this page' : c.scope === 'report' ? 'the open report' : 'all data'}`)
  if (c.reportingYear) lines.push(`reporting_year: ${c.reportingYear}`)
  if (c.frameworkId) lines.push(`framework_id: ${c.frameworkId.replace(/[^\w.-]/g, '')}`)
  if (c.periodId) lines.push(`period_id: ${c.periodId}`)
  if (c.reportId) lines.push(`report_id: ${c.reportId}`)
  if (c.selected) {
    lines.push(`selected ${c.selected.kind}: ${c.selected.id.replace(/[^\w|:.-]/g, '')}`)
    if (c.selected.label) lines.push(`selected title: ${untrusted(c.selected.label, 300)}`)
  }
  if (lines.length === 0) return ''
  return `\n\n<page_context>\nWhat the person has open (hints from the interface; ids are checked again by the tools):\n${lines.join('\n')}\n</page_context>`
}

function conversation(messages: AiAssistantMessage[], context: AiPageContext | undefined): LlmMessage[] {
  const out: LlmMessage[] = messages.map((m) => ({ role: m.role, content: m.content }))
  const last = out.at(-1)
  if (last?.role === 'user' && typeof last.content === 'string') last.content += contextBlock(context)
  return out
}

function serialise(data: Record<string, unknown>): string {
  const json = JSON.stringify(data)
  if (json.length <= TOOL_RESULT_MAX_CHARS) return json
  // Too large for one result: tell the model to narrow the query instead of sending a cut-off object.
  return JSON.stringify({
    status: 'too_large',
    note: 'The result is too large to return. Call the tool again with a filter or a smaller limit.',
  })
}

const CITE_MARKER = /\[(c\d+)\]/g
const TOO_LARGE = '"status":"too_large"'

export async function runAssistant(input: AssistantRunInput): Promise<AiAssistantResult> {
  const { ctx, provider, locale } = input
  /** Set once `done` is out: a tool that outlives the deadline must not add events after it. */
  let over = false
  const emit = (event: AiStreamEvent) => {
    if (!over) input.emit(event)
  }
  const citations = new Map<string, AiCitation>()
  const citationKeys = new Map<string, string>()
  const links = new Map<string, AiAction>()
  const linkKeys = new Map<string, string>()
  const steps: AiToolStep[] = []
  /** What the tools returned that an answer may state as a figure or a date. */
  const facts: NumeralFacts = { values: [], texts: [], dates: [] }

  const toolRun: ToolRun = {
    ctx,
    locale,
    cite(source) {
      const identity = `${source.kind}:${source.id}`
      const known = citationKeys.get(identity)
      if (known) return known
      const key = `c${citations.size + 1}`
      citationKeys.set(identity, key)
      citations.set(key, { key, ...source })
      return key
    },
    link(action) {
      const known = linkKeys.get(action.href)
      if (known) return known
      const id = `a${links.size + 1}`
      linkKeys.set(action.href, id)
      links.set(id, { id, ...action })
      return id
    },
  }

  const step = (s: AiToolStep) => {
    if (over) return
    const i = steps.findIndex((x) => x.id === s.id)
    if (i >= 0) steps[i] = s
    else steps.push(s)
    emit({ event: 'tool', data: s })
  }

  /** Run one data tool call; never throws. Returns the text handed back to the model. */
  async function execute(call: LlmToolCall): Promise<{ content: string; isError: boolean }> {
    const tl = findTool(call.name)
    if (!tl)
      return { content: JSON.stringify({ status: 'error', error: `Unknown tool "${call.name}".` }), isError: true }
    const name: AiToolName = tl.name
    const title = t(locale, `ai.tool.${name}`)
    step({ id: call.id, name, status: 'running', title })
    if (!toolAllowed(tl, ctx)) {
      step({ id: call.id, name, status: 'denied', title, summary: t(locale, 'ai.tool.result.denied') })
      return {
        content: JSON.stringify({ status: 'denied', note: 'The signed-in person does not have access to this area.' }),
        isError: false,
      }
    }
    const parsed = tl.input.safeParse(call.input)
    if (!parsed.success) {
      step({ id: call.id, name, status: 'error', title, summary: t(locale, 'ai.tool.result.invalid') })
      const issues = parsed.error.issues
        .slice(0, 5)
        .map((i) => `${i.path.map(String).join('.') || 'input'}: ${i.message}`)
      return { content: JSON.stringify({ status: 'invalid_input', issues }), isError: true }
    }
    const before = citations.size
    try {
      const out = await tl.run(toolRun, parsed.data)
      const content = serialise({ status: 'ok', count: out.count, ...out.data })
      // Only what the model was actually shown can be a source.
      if (!content.includes(TOO_LARGE)) {
        collectFacts({ count: out.count, data: out.data, facts: out.facts }, facts)
      }
      step({
        id: call.id,
        name,
        status: 'done',
        title,
        summary:
          out.count > 0 ? t(locale, 'ai.tool.result.count', { count: out.count }) : t(locale, 'ai.tool.result.none'),
      })
      const fresh = [...citations.values()].slice(before)
      if (fresh.length > 0) emit({ event: 'citations', data: { citations: fresh } })
      return { content, isError: false }
    } catch (err) {
      // A tool failure is the model's to report; the exception text stays in the log.
      log.warn('ai_assistant_tool_failed', { requestId: ctx.requestId, tool: name, ...describeError(err) })
      step({ id: call.id, name, status: 'error', title, summary: t(locale, 'ai.tool.result.error') })
      return {
        content: JSON.stringify({ status: 'error', error: 'This data could not be read right now.' }),
        isError: true,
      }
    }
  }

  const system = assistantSystemPrompt(locale, { demo: input.demo })
  const tools = assistantToolDefinitions()
  const messages = conversation(input.messages, input.context)
  let text = ''
  let stopReason: AiStopReason = 'max_steps'
  let error: AiAssistantResult['error']
  let insufficient = false
  let actionIds: string[] = []
  let followUps: string[] = []
  let retried = false

  /** Read afresh each time: the signal changes while the run awaits. */
  const stopRequested = (): boolean => input.signal?.aborted === true
  /** The run was stopped from outside: say which way, in-band. */
  const stopped = () => {
    const timedOut = deadlineExceeded(input.signal)
    if (timedOut) log.warn('ai_assistant_deadline', { requestId: ctx.requestId, steps: steps.length })
    stopReason = 'error'
    text = ''
    error = timedOut
      ? { code: 'ai_timeout', message: t(locale, 'ai.assistant.timeout'), retryable: true }
      : { code: 'aborted', message: t(locale, 'ai.assistant.failed'), retryable: false }
    // A tool still shown as running will not finish.
    for (const s of steps)
      if (s.status === 'running') step({ ...s, status: 'error', summary: t(locale, 'ai.tool.result.error') })
  }

  for (let turn = 0; turn < ASSISTANT_MAX_STEPS; turn++) {
    if (stopRequested()) {
      stopped()
      break
    }
    let streamed = false
    const result = await provider.stream(
      {
        system,
        cacheSystem: true,
        messages,
        tools,
        maxTokens: ANSWER_MAX_TOKENS,
        effort: 'medium',
        signal: input.signal,
      },
      (e) => {
        streamed = true
        emit({ event: 'text', data: { delta: e.delta } })
      },
    )

    if (!result.ok) {
      if (streamed) emit({ event: 'reset', data: {} })
      if (result.code === 'refused') {
        stopReason = 'refused'
        text = t(locale, 'ai.assistant.refused')
        break
      }
      // One retry for a dropped connection or an unparseable tool input; not for an aborted request.
      if (result.code === 'provider_error' && !retried && !stopRequested()) {
        retried = true
        turn--
        continue
      }
      if (result.code === 'aborted' || stopRequested()) {
        stopped()
        break
      }
      log.warn('ai_assistant_provider_failed', { requestId: ctx.requestId, code: result.code, detail: result.error })
      stopReason = 'error'
      text = ''
      error = { code: 'ai_provider_failed', message: t(locale, 'ai.assistant.failed'), retryable: true }
      break
    }

    const closing = result.toolCalls.filter((c) => c.name === SUGGEST_NEXT_TOOL)
    const dataCalls = result.toolCalls.filter((c) => c.name !== SUGGEST_NEXT_TOOL)
    for (const c of closing) {
      const parsed = suggestNextInput.safeParse(c.input)
      if (!parsed.success) continue
      insufficient ||= parsed.data.insufficient_data === true
      actionIds = parsed.data.action_ids ?? actionIds
      followUps = parsed.data.follow_ups ?? followUps
    }

    if (result.stopReason === 'max_tokens') {
      text = result.text
      stopReason = 'truncated'
      break
    }
    if (dataCalls.length === 0 && (closing.length === 0 || result.text.trim())) {
      text = result.text
      stopReason = 'complete'
      break
    }

    // The model wants data (or closed without answering): any text of this turn was interim.
    if (streamed) emit({ event: 'reset', data: {} })
    messages.push(result.assistant)
    let outputs: Array<{ content: string; isError: boolean }>
    try {
      // A slow read does not hold the run past its deadline.
      outputs = await untilAborted(Promise.all(dataCalls.map((c) => execute(c))), input.signal)
    } catch {
      stopped()
      break
    }
    dataCalls.forEach((c, i) => {
      const out = outputs[i]
      if (out)
        messages.push({ role: 'tool', toolCallId: c.id, name: c.name, content: out.content, isError: out.isError })
    })
    for (const c of closing) {
      messages.push({
        role: 'tool',
        toolCallId: c.id,
        name: c.name,
        content: JSON.stringify({
          status: 'ok',
          note: dataCalls.length === 0 ? 'Noted. Now write the answer for the person.' : 'Noted.',
        }),
      })
    }
    text = result.text
  }

  if (stopReason === 'max_steps') {
    emit({ event: 'reset', data: {} })
    text = t(locale, 'ai.assistant.max_steps')
    emit({ event: 'text', data: { delta: text } })
  } else if (stopReason === 'refused') {
    emit({ event: 'text', data: { delta: text } })
  } else if (stopReason === 'complete' && insufficient) {
    stopReason = 'insufficient_data'
    if (!text.trim()) {
      text = t(locale, 'ai.assistant.insufficient')
      emit({ event: 'text', data: { delta: text } })
    }
  }

  // Citations: the keys the text uses, in order; markers that name nothing are dropped.
  const usedKeys: string[] = []
  const cleaned = text.replace(CITE_MARKER, (marker, key: string) => {
    if (!citations.has(key)) return ''
    if (!usedKeys.includes(key)) usedKeys.push(key)
    return marker
  })
  const actions = actionIds
    .map((id) => links.get(id))
    .filter((a): a is AiAction => Boolean(a))
    .slice(0, MAX_ACTIONS)
  if (actions.length > 0) emit({ event: 'actions', data: { actions } })
  if (error) emit({ event: 'error', data: error })

  const usage = input.usage()
  emit({ event: 'usage', data: usage })
  const result: AiAssistantResult = {
    text: cleaned,
    citations: usedKeys.map((k) => citations.get(k)).filter((c): c is AiCitation => Boolean(c)),
    actions,
    followUps: stopReason === 'complete' || stopReason === 'insufficient_data' ? followUps : [],
    steps,
    stopReason,
    numerals:
      stopReason === 'complete' || stopReason === 'insufficient_data' || stopReason === 'truncated'
        ? checkNumerals(
            cleaned,
            // The user's own words. Assistant turns are supplied by the client and prove nothing.
            [...facts.texts, ...input.messages.filter((m) => m.role === 'user').map((m) => m.content)],
            [
              ...facts.values,
              ...[...citations.values()].flatMap((c) => [c.year, c.value == null ? null : Number(c.value)]),
              input.context?.reportingYear,
            ],
            { dates: facts.dates },
          )
        : { verified: true, unverified: [] },
    usage,
    ...(error ? { error } : {}),
  }
  emit({ event: 'done', data: result })
  over = true
  return result
}
