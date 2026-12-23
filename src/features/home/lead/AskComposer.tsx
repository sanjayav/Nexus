import { useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowUp, CornerDownLeft } from 'lucide-react'
import { useAssistant } from '../../../lib/assistantSlot'
import type { HomePersona } from '../../../../shared/home'

/** Which three suggested questions fit the persona's work. */
function promptSet(persona: HomePersona): 'contributor' | 'review' | 'cycle' {
  if (persona === 'contributor') return 'contributor'
  if (persona === 'reviewer' || persona === 'approver') return 'review'
  return 'cycle'
}

/**
 * "Search or ask" on the home: one field under the greeting that hands the
 * question to the AI assistant panel (lib/assistantSlot), the reporting period
 * and framework it will answer for as context chips, and three suggested
 * questions as rows. Hidden when no assistant is mounted; the rule-based
 * "Needs you" list below stays the source of truth for what to do next.
 */
export default function AskComposer({
  persona,
  period,
  framework,
  className = '',
}: {
  persona: HomePersona
  /** Label of the open reporting period, when there is one. */
  period?: string | null
  /** Display name of the active framework, when there is one. */
  framework?: string | null
  className?: string
}) {
  const { t } = useTranslation()
  const assistant = useAssistant()
  const [text, setText] = useState('')
  const field = useRef<HTMLTextAreaElement>(null)
  if (!assistant.available) return null

  const ask = (q: string) => {
    const question = q.trim()
    if (!question) return
    assistant.ask(question, 'page')
    setText('')
    if (field.current) field.current.style.height = ''
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    ask(text)
  }
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      ask(text)
    }
  }
  const set = promptSet(persona)
  const chips = [period, framework].filter((c): c is string => Boolean(c))

  return (
    <section className={className} data-home-block="ask" aria-label={t('home.ask.region')}>
      <form
        onSubmit={submit}
        className="rounded-float border border-[var(--border-strong)] bg-[var(--bg-primary)] shadow-[var(--shadow-card)] transition-[border-color,box-shadow] duration-micro ease-out focus-within:border-[var(--border-focus)] focus-within:shadow-[0_0_0_3px_var(--color-accent-tint)]"
      >
        <label htmlFor="home-ask" className="sr-only">
          {t('home.ask.aria')}
        </label>
        <textarea
          id="home-ask"
          ref={field}
          rows={1}
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            e.target.style.height = 'auto'
            e.target.style.height = `${Math.min(e.target.scrollHeight, 132)}px`
          }}
          onKeyDown={onKeyDown}
          placeholder={t('home.ask.placeholder')}
          className="block max-h-[132px] min-h-[44px] w-full resize-none bg-transparent px-3.5 pb-1 pt-3 text-body text-[var(--text-primary)] outline-none placeholder:text-[var(--text-quaternary)] focus-visible:outline-none"
        />
        <div className="flex items-center gap-2 px-2.5 pb-2.5 pt-1">
          <ul className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5" aria-label={t('home.ask.context')}>
            {chips.map((c) => (
              <li
                key={c}
                className="inline-flex h-6 max-w-[220px] items-center truncate rounded-full border border-[var(--border-default)] px-2 text-caption text-[var(--text-secondary)]"
              >
                <span className="truncate">{c}</span>
              </li>
            ))}
          </ul>
          <span
            className="hidden items-center gap-1 text-caption text-[var(--text-tertiary)] sm:inline-flex"
            aria-hidden
          >
            <CornerDownLeft className="h-3 w-3" />
            {t('home.ask.enter')}
          </span>
          <button
            type="submit"
            disabled={!text.trim()}
            aria-label={t('home.ask.send')}
            className="inline-flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-control bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)] transition-[background-color,opacity] duration-micro ease-out hover:bg-[var(--btn-primary-bg-hover)] disabled:opacity-30"
          >
            <ArrowUp className="h-4 w-4" aria-hidden />
          </button>
        </div>
      </form>
      <ul className="mt-2" aria-label={t('home.ask.suggested')}>
        {([1, 2, 3] as const).map((n) => {
          const q = t(`home.ask.prompts.${set}.${n}`)
          return (
            <li key={n} className="border-b border-[var(--border-subtle)] last:border-b-0">
              <button
                type="button"
                onClick={() => ask(q)}
                data-testid={`home-ask-prompt-${n}`}
                className="group flex min-h-[var(--row-h)] w-full items-center gap-3 px-3.5 py-1.5 text-left text-small text-[var(--text-secondary)] transition-colors duration-micro ease-out hover:text-[var(--text-primary)]"
              >
                <span className="min-w-0 flex-1">{q}</span>
                <ArrowUp
                  className="h-3.5 w-3.5 flex-shrink-0 rotate-45 text-[var(--text-quaternary)] transition-colors duration-micro ease-out group-hover:text-[var(--text-primary)]"
                  aria-hidden
                />
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
