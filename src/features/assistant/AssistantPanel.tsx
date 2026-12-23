import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, ArrowRight, ArrowUp, Check, ChevronRight, Plus, Square, X } from 'lucide-react'
import type { AssistantPanelProps, AssistantPrompt, AssistantScope } from '../../lib/assistantSlot'
import { ASSISTANT_SCOPES } from '../../lib/assistantSlot'
import type { AiAction, AiToolStep } from '../../lib/api/ai'
import { useIsBelowLg } from '../../lib/breakpoints'
import { useAuth } from '../../lib/session'
import { Button, IconButton, SegmentedControl, SkeletonText } from '../../ui'
import { AiLabel } from '../../components/AiLabel'
import AiGate from '../../components/ai/AiGate'
import CitedText, { Caret } from '../../components/ai/CitedText'
import { SourceList } from '../../components/ai/Sources'
import { useAiFeature } from '../../components/ai/availability'
import { citedInOrder } from '../../components/ai/citations'
import type { AssistantTurn, Turn } from './conversation'
import { usePageContext, type ContextChip, type ContextChipId } from './pageContext'
import { useConversation } from './useConversation'

/** Hand-offs already asked, so reopening the column does not ask the same one again. */
const handled = new WeakSet<AssistantPrompt>()

/** Which set of starter questions fits the page. */
function suggestionGroup(pathname: string): 'collect' | 'review' | 'report' | 'general' {
  if (pathname.startsWith('/workflow')) return 'review'
  if (pathname.startsWith('/reports') || pathname.startsWith('/disclosure-editor')) return 'report'
  if (pathname.startsWith('/data') || pathname.startsWith('/my-tasks') || pathname.startsWith('/calculators'))
    return 'collect'
  return 'general'
}

/**
 * The AI assistant column (contract: lib/assistantSlot.ts).
 *
 * A conversation over the workspace's stored data: the answer arrives as
 * plain text with numbered source chips, the tool steps it took, suggested
 * next steps (links only) and follow-up questions. Every answer carries the
 * AI label. When the server will not run it (AI off, not configured, the
 * read-only demo, an expired trial) the column says so instead.
 *
 * Keyboard: Enter sends, Shift+Enter breaks the line, Esc stops a running
 * answer and otherwise closes the column and returns focus to its toggle.
 */
export default function AssistantPanel({ prompt, onClose }: AssistantPanelProps) {
  const { t } = useTranslation()
  const { user } = useAuth()
  const { pathname } = useLocation()
  const belowLg = useIsBelowLg()
  const feature = useAiFeature('assistant')
  const [scope, setScope] = useState<AssistantScope>(prompt?.scope ?? 'page')
  const page = usePageContext(scope)
  const { conversation, streaming, ask, stop, reset } = useConversation(user?.id ?? user?.email ?? '', feature.refuse)
  const [draft, setDraft] = useState('')
  const field = useRef<HTMLTextAreaElement>(null)
  const log = useRef<HTMLDivElement>(null)
  const pinned = useRef(true)
  const titleId = useId()
  const gated = feature.status === 'off'
  const turns = conversation.turns

  const close = useCallback(() => {
    onClose()
    requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-assistant-toggle]')?.focus())
  }, [onClose])

  const send = useCallback(
    (text: string, as: AssistantScope = scope) => {
      if (gated) return
      pinned.current = true
      ask(text, { ...page.context, scope: as })
    },
    [ask, gated, page.context, scope],
  )

  // A question handed over from the palette or a page: ask it once.
  const sendRef = useRef(send)
  sendRef.current = send
  useEffect(() => {
    if (!prompt || handled.has(prompt) || feature.status === 'checking') return
    // Deferred by a tick so a development double-mount cannot ask twice or abort the first ask.
    const id = window.setTimeout(() => {
      handled.add(prompt)
      setScope(prompt.scope)
      sendRef.current(prompt.text, prompt.scope)
    }, 0)
    return () => window.clearTimeout(id)
  }, [prompt, feature.status])

  // Focus lands in the question field as soon as it exists.
  const usable = feature.status === 'ready' || feature.status === 'unknown'
  useEffect(() => {
    if (usable) field.current?.focus()
  }, [usable])

  // Follow the answer while it grows, unless the reader has scrolled up.
  useLayoutEffect(() => {
    const el = log.current
    if (el && pinned.current) el.scrollTop = el.scrollHeight
  }, [turns])

  const submit = () => {
    const text = draft.trim()
    if (!text || streaming) return
    setDraft('')
    send(text)
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== 'Escape') return
    e.stopPropagation()
    if (streaming) stop()
    else close()
  }

  const lastAnswer = turns.at(-1)
  const status =
    lastAnswer?.role !== 'assistant'
      ? ''
      : lastAnswer.status === 'streaming'
        ? (runningStep(lastAnswer.steps)?.title ?? t('assistant.status.thinking'))
        : lastAnswer.status === 'done'
          ? t('assistant.status.ready')
          : lastAnswer.status === 'stopped'
            ? t('assistant.status.stopped')
            : t('assistant.status.failed')

  return (
    <div
      className="flex min-h-0 flex-1 flex-col bg-[var(--bg-panel)]"
      onKeyDown={onKeyDown}
      aria-labelledby={titleId}
      data-testid="assistant-panel"
    >
      <header className="flex h-12 flex-shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] pl-4 pr-2">
        <h2 id={titleId} className="text-small font-semibold text-[var(--text-primary)]">
          {t('assistant.title')}
        </h2>
        <div className="flex items-center gap-0.5">
          {turns.length > 0 && (
            <IconButton
              size="sm"
              label={t('assistant.new')}
              icon={<Plus />}
              onClick={() => {
                reset()
                field.current?.focus()
              }}
            />
          )}
          <IconButton size="sm" label={t('assistant.close')} icon={<X />} onClick={close} />
        </div>
      </header>

      {feature.status === 'checking' ? (
        <div className="flex-1 px-4 py-5" aria-busy="true">
          <SkeletonText lines={3} />
        </div>
      ) : gated && feature.reason ? (
        <AiGate reason={feature.reason} />
      ) : (
        <>
          <div
            ref={log}
            role="log"
            aria-label={t('assistant.log')}
            aria-busy={streaming}
            tabIndex={-1}
            onScroll={(e) => {
              const el = e.currentTarget
              pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48
            }}
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4"
          >
            {turns.length === 0 ? (
              <Welcome group={suggestionGroup(pathname)} demo={feature.demo} onAsk={(q) => send(q)} />
            ) : (
              <ol className="space-y-5">
                {turns.map((turn, i) => (
                  <li key={turn.id}>
                    <TurnView
                      turn={turn}
                      fallbackLabel={feature.label}
                      last={i === turns.length - 1}
                      onAsk={(q) => send(q)}
                      onRetry={() => {
                        const q = turns.at(i - 1)
                        if (i > 0 && q?.role === 'user') send(q.text)
                      }}
                      onNavigate={belowLg ? onClose : undefined}
                    />
                  </li>
                ))}
              </ol>
            )}
          </div>
          <p className="sr-only" role="status" aria-live="polite">
            {status}
          </p>

          <Composer
            fieldRef={field}
            value={draft}
            onChange={setDraft}
            onSubmit={submit}
            onStop={stop}
            streaming={streaming}
            scope={scope}
            onScope={setScope}
            reportScope={page.reportId != null}
            chips={page.chips}
            onRemoveChip={page.remove}
          />
        </>
      )}
    </div>
  )
}

const runningStep = (steps: readonly AiToolStep[]) => [...steps].reverse().find((s) => s.status === 'running')

function Welcome({
  group,
  demo,
  onAsk,
}: {
  group: 'collect' | 'review' | 'report' | 'general'
  demo: boolean
  onAsk: (q: string) => void
}) {
  const { t } = useTranslation()
  return (
    <div className="pt-2">
      <h3 className="type-h3 text-[var(--text-primary)]">{t('assistant.welcome.title')}</h3>
      <p className="mt-1.5 text-small text-[var(--text-secondary)]">{t('assistant.welcome.body')}</p>
      {demo && <p className="mt-2 text-caption text-[var(--text-tertiary)]">{t('assistant.welcome.demo')}</p>}
      <ul className="mt-5 divide-y divide-[var(--border-subtle)] border-y border-[var(--border-subtle)]">
        {[0, 1, 2].map((i) => {
          const q = t(`assistant.suggest.${group}.${i}`)
          return (
            <li key={i}>
              <button
                type="button"
                onClick={() => onAsk(q)}
                className="group flex w-full items-center justify-between gap-3 py-2.5 text-left text-small text-[var(--text-primary)] transition-colors duration-micro hover:text-[var(--color-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--border-focus)]"
              >
                <span>{q}</span>
                <ArrowRight
                  className="h-3.5 w-3.5 flex-shrink-0 text-[var(--text-quaternary)] group-hover:text-[var(--color-accent)]"
                  aria-hidden
                />
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function TurnView({
  turn,
  fallbackLabel,
  last,
  onAsk,
  onRetry,
  onNavigate,
}: {
  turn: Turn
  fallbackLabel: string | null
  last: boolean
  onAsk: (q: string) => void
  onRetry: () => void
  onNavigate?: () => void
}) {
  if (turn.role === 'user') {
    return (
      <h3 className="whitespace-pre-wrap break-words text-small font-semibold text-[var(--text-primary)]">
        {turn.text}
      </h3>
    )
  }
  return (
    <Answer
      turn={turn}
      fallbackLabel={fallbackLabel}
      last={last}
      onAsk={onAsk}
      onRetry={onRetry}
      onNavigate={onNavigate}
    />
  )
}

function Answer({
  turn,
  fallbackLabel,
  last,
  onAsk,
  onRetry,
  onNavigate,
}: {
  turn: AssistantTurn
  fallbackLabel: string | null
  last: boolean
  onAsk: (q: string) => void
  onRetry: () => void
  onNavigate?: () => void
}) {
  const { t } = useTranslation()
  const streaming = turn.status === 'streaming'
  const running = runningStep(turn.steps)
  const sources = citedInOrder(turn.text, turn.citations).map((citation, i) => ({ n: i + 1, citation }))
  const insufficient = turn.stopReason === 'insufficient_data'
  const note =
    turn.status === 'stopped'
      ? t('assistant.note.stopped')
      : turn.stopReason === 'max_steps'
        ? t('assistant.note.max_steps')
        : turn.stopReason === 'truncated'
          ? t('assistant.note.truncated')
          : turn.stopReason === 'refused'
            ? t('assistant.note.refused')
            : null

  return (
    <article
      className="-mt-3 space-y-3"
      data-answer-status={turn.status}
      data-stop-reason={turn.stopReason ?? undefined}
    >
      {streaming && !turn.text && (
        <p className="text-small text-[var(--text-tertiary)]" data-testid="assistant-step">
          {running?.title ?? t('assistant.status.thinking')}
          <Caret />
        </p>
      )}

      {turn.text &&
        (insufficient ? (
          <div className="border-l-2 border-[var(--border-strong)] pl-3" data-testid="assistant-insufficient">
            <p className="text-small font-medium text-[var(--text-primary)]">{t('assistant.insufficient.title')}</p>
            <CitedText
              text={turn.text}
              citations={turn.citations}
              onOpenSource={onNavigate}
              className="mt-1 text-small text-[var(--text-secondary)]"
            />
          </div>
        ) : (
          <CitedText
            text={turn.text}
            citations={turn.citations}
            unverified={turn.unverified}
            caret={streaming}
            onOpenSource={onNavigate}
            className="text-small"
          />
        ))}

      {streaming && turn.text && running && (
        <p className="text-caption text-[var(--text-tertiary)]" data-testid="assistant-step">
          {running.title}
        </p>
      )}

      {turn.status === 'error' && turn.error && (
        <ErrorNote error={turn.error} canRetry={last && turn.error.retryable} onRetry={onRetry} />
      )}

      {note && <p className="text-caption text-[var(--text-tertiary)]">{note}</p>}

      {!streaming && turn.unverified.length > 0 && (
        <p role="note" className="flex items-start gap-1.5 text-caption text-[var(--text-secondary)]">
          <AlertTriangle className="mt-px h-3.5 w-3.5 flex-shrink-0 text-[var(--status-warning)]" aria-hidden />
          {t('assistant.flagged.answer', { count: turn.unverified.length })}
        </p>
      )}

      {!streaming && <SourceList sources={sources} onOpen={onNavigate} />}
      {turn.steps.length > 0 && !(streaming && !turn.text) && <Steps steps={turn.steps} />}
      {!streaming && turn.actions.length > 0 && <Actions actions={turn.actions} onNavigate={onNavigate} />}

      {(turn.text || turn.status !== 'error') && (
        <div>
          <AiLabel meta={turn.label} label={turn.label?.ai_label ?? fallbackLabel} />
        </div>
      )}

      {last && turn.status === 'done' && turn.followUps.length > 0 && (
        <ul className="flex flex-wrap gap-1.5 pt-1" aria-label={t('assistant.followUps')}>
          {turn.followUps.map((q) => (
            <li key={q} className="max-w-full">
              <button
                type="button"
                onClick={() => onAsk(q)}
                className="chip h-auto min-h-6 max-w-full whitespace-normal py-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
              >
                {q}
              </button>
            </li>
          ))}
        </ul>
      )}
    </article>
  )
}

function ErrorNote({
  error,
  canRetry,
  onRetry,
}: {
  error: NonNullable<AssistantTurn['error']>
  canRetry: boolean
  onRetry: () => void
}) {
  const { t } = useTranslation()
  const text =
    error.code === 'rate_limited'
      ? error.retryAfter
        ? t('assistant.error.rate_limited_in', { count: error.retryAfter })
        : t('assistant.error.rate_limited')
      : error.code === 'ai_budget_exceeded'
        ? t('assistant.error.ai_budget_exceeded')
        : error.code === 'stream_interrupted'
          ? t('assistant.error.interrupted')
          : error.message || t('assistant.error.generic')
  return (
    <div
      role="alert"
      data-testid="assistant-error"
      data-code={error.code}
      className="border-l-2 border-[var(--status-danger)] pl-3"
    >
      <p className="text-small text-[var(--text-primary)]">{text}</p>
      {canRetry && (
        <Button size="sm" variant="secondary" className="mt-2" onClick={onRetry}>
          {t('assistant.retry')}
        </Button>
      )}
    </div>
  )
}

function Steps({ steps }: { steps: readonly AiToolStep[] }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const id = useId()
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
        className="inline-flex items-center gap-1 rounded-control text-caption text-[var(--text-tertiary)] transition-colors duration-micro hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
      >
        <ChevronRight
          className={`h-3.5 w-3.5 transition-transform duration-fast motion-reduce:transition-none ${open ? 'rotate-90' : ''}`}
          aria-hidden
        />
        {t('assistant.steps.count', { count: steps.length })}
      </button>
      {open && (
        <ol id={id} className="mt-1.5 space-y-1 border-l border-[var(--border-default)] pl-3">
          {steps.map((s) => (
            <li key={s.id} className="flex items-baseline gap-2 text-caption text-[var(--text-secondary)]">
              <span className="min-w-0 flex-1">
                {s.title}
                {s.summary && <span className="text-[var(--text-tertiary)]"> · {s.summary}</span>}
              </span>
              <span className="flex-shrink-0 text-[var(--text-tertiary)]">
                {s.status === 'done' ? (
                  <Check className="h-3 w-3 translate-y-0.5" aria-label={t('assistant.steps.done')} />
                ) : (
                  t(`assistant.steps.${s.status}`)
                )}
              </span>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}

/** In-app paths only: an action never leaves the application and nothing is executed. */
const inApp = (href: string) => href.startsWith('/') && !href.startsWith('//')

function Actions({ actions, onNavigate }: { actions: readonly AiAction[]; onNavigate?: () => void }) {
  const { t } = useTranslation()
  const links = actions.filter((a) => inApp(a.href))
  if (links.length === 0) return null
  return (
    <ul className="space-y-1.5" aria-label={t('assistant.actions.title')}>
      {links.map((a) => (
        <li key={a.id}>
          <Link
            to={a.href}
            onClick={onNavigate}
            data-testid="assistant-action"
            className="group flex items-center justify-between gap-3 rounded-control border border-[var(--border-default)] px-3 py-2 transition-colors duration-micro hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
          >
            <span className="min-w-0">
              <span className="block text-caption text-[var(--text-tertiary)]">
                {t(`assistant.actions.kind.${a.kind}`)}
              </span>
              <span className="block truncate text-small text-[var(--text-primary)]">{a.label}</span>
            </span>
            <ArrowRight
              className="h-3.5 w-3.5 flex-shrink-0 text-[var(--text-quaternary)] group-hover:text-[var(--text-primary)]"
              aria-hidden
            />
          </Link>
        </li>
      ))}
    </ul>
  )
}

function Composer({
  fieldRef,
  value,
  onChange,
  onSubmit,
  onStop,
  streaming,
  scope,
  onScope,
  reportScope,
  chips,
  onRemoveChip,
}: {
  fieldRef: React.RefObject<HTMLTextAreaElement>
  value: string
  onChange: (v: string) => void
  onSubmit: () => void
  onStop: () => void
  streaming: boolean
  scope: AssistantScope
  onScope: (s: AssistantScope) => void
  reportScope: boolean
  chips: readonly ContextChip[]
  onRemoveChip: (id: ContextChipId) => void
}) {
  const { t } = useTranslation()
  const hintId = useId()

  // Grow with the text, up to six lines.
  useLayoutEffect(() => {
    const el = fieldRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 132)}px`
  }, [value, fieldRef])

  return (
    <div className="flex-shrink-0 border-t border-[var(--border-subtle)] px-3 pb-3 pt-2.5">
      {chips.length > 0 && scope !== 'all' && (
        <ul className="mb-2 flex flex-wrap gap-1" aria-label={t('assistant.context.title')}>
          {chips.map((c) => (
            <li
              key={c.id}
              data-context-chip={c.id}
              className="inline-flex h-6 max-w-full items-center gap-0.5 rounded-full border border-[var(--border-default)] pl-2 pr-0.5 text-caption text-[var(--text-secondary)]"
            >
              <span className="truncate">{c.label}</span>
              <button
                type="button"
                onClick={() => onRemoveChip(c.id)}
                aria-label={t('assistant.context.remove', { label: c.label })}
                className="inline-flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full text-[var(--text-tertiary)] transition-colors duration-micro hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
              >
                <X className="h-3 w-3" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault()
          onSubmit()
        }}
        className="rounded-panel border border-[var(--border-strong)] bg-[var(--bg-primary)] transition-[border-color,box-shadow] duration-micro focus-within:border-[var(--border-focus)] focus-within:shadow-[0_0_0_3px_var(--color-accent-tint)]"
      >
        <textarea
          ref={fieldRef}
          rows={1}
          value={value}
          maxLength={4000}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              onSubmit()
            }
          }}
          placeholder={t('assistant.composer.placeholder')}
          aria-label={t('assistant.composer.label')}
          aria-describedby={hintId}
          className="block w-full resize-none border-0 bg-transparent px-3 pt-2.5 text-small text-[var(--text-primary)] shadow-none outline-none placeholder:text-[var(--text-quaternary)] focus:shadow-none focus:outline-none focus-visible:shadow-none focus-visible:outline-none"
        />
        <div className="flex items-center justify-between gap-2 px-1.5 pb-1.5 pt-1">
          <SegmentedControl
            size="sm"
            aria-label={t('assistant.scope.label')}
            value={scope}
            onChange={onScope}
            options={ASSISTANT_SCOPES.map((s) => ({
              value: s,
              label: t(`assistant.scope.${s}`),
              disabled: s === 'report' && !reportScope,
            }))}
          />
          {streaming ? (
            <IconButton
              type="button"
              size="sm"
              label={t('assistant.composer.stop')}
              icon={<Square className="fill-current" />}
              onClick={onStop}
              data-testid="assistant-stop"
            />
          ) : (
            <Button
              type="submit"
              size="sm"
              variant="primary"
              disabled={!value.trim()}
              aria-label={t('assistant.composer.send')}
              className="!w-7 !px-0"
              icon={<ArrowUp className="h-3.5 w-3.5" aria-hidden />}
            />
          )}
        </div>
      </form>
      <p id={hintId} className="sr-only">
        {t('assistant.composer.hint')}
      </p>
    </div>
  )
}
