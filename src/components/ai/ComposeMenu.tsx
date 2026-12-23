import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowUp } from 'lucide-react'
import type { AiDraftAction } from '../../lib/api/ai'
import { IconButton, controlClass } from '../../ui'

/** The ways a selection can be reworked, in menu order. */
const SELECTION_ACTIONS = [
  'rewrite',
  'shorten',
  'expand',
  'formal',
  'translate',
] as const satisfies readonly AiDraftAction[]
export type SelectionAction = (typeof SELECTION_ACTIONS)[number]

export interface ComposeRequest {
  action: SelectionAction
  /** Free instruction from the prompt field; '' for a preset on its own. */
  instruction: string
}

/**
 * ComposeMenu — the AI menu for selected text: a prompt field ("make it
 * about the Scope 2 reduction") and the presets Rewrite / Shorten / Expand /
 * More formal / Translate. Enter in the field rewrites with that instruction;
 * a preset uses the field's text as extra instruction when there is any.
 *
 * Keyboard: opens with focus in the field, ↓/↑ move through the presets,
 * Esc or a click outside closes and returns focus to the trigger.
 */
export default function ComposeMenu({
  trigger,
  onRequest,
  disabled = false,
  align = 'start',
}: {
  trigger: (props: {
    ref: (el: HTMLButtonElement | null) => void
    onClick: () => void
    'aria-haspopup': 'dialog'
    'aria-expanded': boolean
    'aria-controls': string
    disabled: boolean
  }) => ReactNode
  onRequest: (request: ComposeRequest) => void
  disabled?: boolean
  align?: 'start' | 'end'
}) {
  const { t } = useTranslation()
  const id = useId()
  const [open, setOpen] = useState(false)
  const [instruction, setInstruction] = useState('')
  const root = useRef<HTMLDivElement>(null)
  const triggerEl = useRef<HTMLButtonElement | null>(null)
  const field = useRef<HTMLInputElement>(null)

  const close = (refocus = true) => {
    setOpen(false)
    if (refocus) triggerEl.current?.focus()
  }

  useEffect(() => {
    if (!open) return
    field.current?.focus()
    const outside = (e: MouseEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', outside)
    return () => document.removeEventListener('mousedown', outside)
  }, [open])

  const run = (action: SelectionAction) => {
    onRequest({ action, instruction: instruction.trim() })
    setInstruction('')
    close(false)
  }

  const move = (e: React.KeyboardEvent, dir: 1 | -1) => {
    const stops = Array.from(root.current?.querySelectorAll<HTMLElement>('[data-compose-stop]') ?? [])
    const at = stops.indexOf(document.activeElement as HTMLElement)
    const next = stops.at((at + dir + stops.length) % stops.length)
    if (next) {
      e.preventDefault()
      next.focus()
    }
  }

  return (
    <div ref={root} className="relative inline-flex">
      {trigger({
        ref: (el) => {
          triggerEl.current = el
        },
        onClick: () => setOpen((o) => !o),
        'aria-haspopup': 'dialog',
        'aria-expanded': open,
        'aria-controls': id,
        disabled,
      })}
      {open && (
        <div
          id={id}
          role="dialog"
          aria-label={t('assistant.compose.title')}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation()
              close()
            } else if (e.key === 'ArrowDown') move(e, 1)
            else if (e.key === 'ArrowUp') move(e, -1)
          }}
          className={`absolute top-full z-30 mt-1.5 w-[280px] rounded-float border border-[var(--border-default)] bg-[var(--bg-primary)] p-1.5 shadow-overlay ${align === 'end' ? 'right-0' : 'left-0'}`}
        >
          <form
            className="flex items-center gap-1.5"
            onSubmit={(e) => {
              e.preventDefault()
              if (instruction.trim()) run('rewrite')
            }}
          >
            <input
              ref={field}
              data-compose-stop
              value={instruction}
              onChange={(e) => setInstruction(e.target.value)}
              maxLength={1000}
              placeholder={t('assistant.compose.placeholder')}
              aria-label={t('assistant.compose.prompt')}
              className={controlClass()}
            />
            <IconButton
              type="submit"
              size="md"
              label={t('assistant.compose.submit')}
              icon={<ArrowUp />}
              disabled={!instruction.trim()}
            />
          </form>
          <ul className="mt-1.5 border-t border-[var(--border-subtle)] pt-1.5">
            {SELECTION_ACTIONS.map((a) => (
              <li key={a}>
                <button
                  type="button"
                  data-compose-stop
                  onClick={() => run(a)}
                  className="flex h-8 w-full items-center rounded-control px-2 text-left text-small text-[var(--text-primary)] transition-colors duration-micro hover:bg-[var(--bg-hover)] focus-visible:bg-[var(--bg-hover)] focus-visible:outline-none"
                >
                  {t(`assistant.compose.action.${a}`)}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
