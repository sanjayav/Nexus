import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useLocation, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Search, ArrowRight, BookMarked, Clock, MessageSquare } from 'lucide-react'
import { useAuth } from '../../lib/session'
import { canAccessRoute } from '../../../shared/access'
import { frameworkName, getActiveFrameworks } from '../../lib/frameworks'
import { ASSISTANT_SCOPES, useAssistant, type AssistantScope } from '../../lib/assistantSlot'
import { useColorMode } from '../../ui/theme'
import Kbd from '../../ui/Kbd'
import {
  GROUPS,
  SYSTEM_COMMANDS,
  actionCommands,
  navigationCommands,
  readRecent,
  type Command,
  type RecentEntry,
} from './commands'
import type { HubLinkState } from './shellContext'

/** Report pages, where "This report" is a meaningful scope for a question. */
const REPORT_ROUTE = /^\/reports\/(?!(?:library|ixbrl|auditor|ai)$)[^/]+/

/**
 * CommandPalette — "Search or ask" (⌘K).
 *
 * Search: pages (the session's own navigation), frameworks, actions and
 * recent places. Ask: when an assistant panel is mounted (lib/assistantSlot)
 * the typed text can be sent to it as a question — the Ask row, or ⌘↵ from
 * anywhere in the list — with a scope chip saying what it is about. The
 * answer continues in the assistant column; the palette only hands it over.
 */
export default function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, i18n } = useTranslation()
  const isZh = i18n.language.startsWith('zh')
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const { permissions, logout } = useAuth()
  const assistant = useAssistant()
  const [query, setQuery] = useState('')
  const [highlight, setHighlight] = useState(0)
  const onReport = REPORT_ROUTE.test(pathname)
  const [scope, setScope] = useState<AssistantScope>('page')
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const permKey = permissions.join(' ')

  const { resolvedColorMode, setColorMode } = useColorMode()
  const toggleTheme = () => setColorMode(resolvedColorMode === 'dark' ? 'light' : 'dark')

  // Read recent nav on open so the list is always fresh.
  const [recent, setRecent] = useState<RecentEntry[]>(() => readRecent())
  useEffect(() => {
    if (open) setRecent(readRecent())
  }, [open])

  const commands = useMemo<Command[]>(() => {
    const frameworks: Command[] = getActiveFrameworks().map((f) => ({
      id: `fw-${f.id}`,
      label: frameworkName(f, isZh ? 'zh' : 'en'),
      literal: true,
      hint: f.code,
      icon: BookMarked,
      group: 'frameworks',
      keywords: `${f.code} ${f.name} ${f.body} ${f.coverage.join(' ')}`,
      run: (c) => c.navigate(`/reports?framework=${encodeURIComponent(f.id)}`),
    }))
    const recents: Command[] = recent
      .filter((r) => canAccessRoute(permissions, r.path))
      .map((r) => ({
        id: `recent:${r.path}`,
        label: r.label,
        hint: r.path,
        icon: Clock,
        group: 'recent',
        run: (c) => c.navigate(r.path),
      }))
    return [
      ...recents,
      ...navigationCommands(permissions),
      ...(canAccessRoute(permissions, '/reports') ? frameworks : []),
      ...actionCommands(permissions),
      ...SYSTEM_COMMANDS,
    ]
    // `permissions` is a fresh array per render; its content is what matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [permKey, recent, isZh])

  const labelOf = (c: Command): string => (c.literal ? c.label : t(c.label, { defaultValue: c.label }))
  const hintOf = (c: Command): string | undefined =>
    !c.hint ? undefined : c.literal || c.group === 'recent' ? c.hint : t(c.hint, { defaultValue: c.hint })

  const text = query.trim()
  const matches = useMemo(() => {
    if (!text) return commands
    const q = text.toLowerCase()
    return commands.filter((c) =>
      [labelOf(c), hintOf(c) ?? '', c.keywords ?? ''].some((s) => s.toLowerCase().includes(q)),
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [commands, text, i18n.language])

  const ask = () => {
    if (text) assistant.ask(text, scope)
    else if (!assistant.open) assistant.toggle()
    onClose()
  }

  // The Ask row: last when something matches, the only row when nothing does.
  const rows = useMemo<Command[]>(() => {
    if (!assistant.available) return matches
    const askRow: Command = {
      id: 'ask',
      label: text ? t('shell.palette.ask', { query: text }) : t('shell.palette.askOpen'),
      literal: true,
      icon: MessageSquare,
      group: 'ask',
      run: ask,
    }
    return [...matches, askRow]
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matches, assistant.available, assistant.open, text, scope, i18n.language])

  const grouped = useMemo(
    () =>
      GROUPS.flatMap((g) => {
        const items = rows.filter((c) => c.group === g.id)
        return items.length ? [{ group: g, items }] : []
      }),
    [rows],
  )
  // Keyboard order is the order on screen.
  const ordered = useMemo(() => grouped.flatMap((g) => g.items), [grouped])

  useEffect(() => {
    if (open) {
      setQuery('')
      setHighlight(0)
      setScope('page')
      requestAnimationFrame(() => inputRef.current?.focus())
    }
  }, [open])

  useEffect(() => {
    setHighlight(0)
  }, [query])

  const run = (c: Command) => {
    c.run({
      navigate: (to, hub) => {
        void navigate(to, hub ? { state: { hub } satisfies HubLinkState } : undefined)
      },
      toggleTheme,
      logout,
    })
    onClose()
  }

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setHighlight((h) => Math.min(ordered.length - 1, h + 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setHighlight((h) => Math.max(0, h - 1))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if ((e.metaKey || e.ctrlKey) && assistant.available) {
        ask()
        return
      }
      const c = ordered.at(highlight)
      if (c) run(c)
    } else if (e.key === 'Escape') {
      e.preventDefault()
      onClose()
    }
  }

  // Keep the highlighted row in view while arrowing through long lists.
  useEffect(() => {
    if (!open) return
    listRef.current?.querySelector<HTMLElement>(`[data-idx="${highlight}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [highlight, open])

  if (typeof document === 'undefined' || !open) return null

  const scopes = ASSISTANT_SCOPES.filter((s) => s !== 'report' || onReport)

  // No open/close animation: the palette is opened by keyboard many times a
  // day, so it appears instantly (Raycast / Linear behaviour).
  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-start justify-center px-3"
      style={{ paddingTop: 'max(12vh, 56px)' }}
      onClick={onClose}
    >
      <div aria-hidden className="absolute inset-0" style={{ background: 'var(--bg-overlay)' }} />

      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-[min(640px,100%)] overflow-hidden rounded-[var(--radius-xl)] border border-[var(--border-default)] bg-[var(--bg-elevated)] shadow-[var(--shadow-overlay)]"
        role="dialog"
        aria-modal="true"
        aria-label={t('shell.palette.ariaLabel')}
        onKeyDown={onKey}
      >
        {/* Input */}
        <div className="flex h-[52px] items-center gap-3 border-b border-[var(--border-subtle)] px-4">
          <Search className="h-[18px] w-[18px] flex-shrink-0 text-[var(--text-tertiary)]" strokeWidth={1.75} />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t(assistant.available ? 'shell.palette.placeholderAsk' : 'shell.palette.placeholder')}
            aria-label={t(assistant.available ? 'shell.palette.placeholderAsk' : 'shell.palette.placeholder')}
            className="flex-1 bg-transparent text-[15px] text-[var(--text-primary)] outline-none placeholder:text-[var(--text-tertiary)] focus-visible:outline-none"
          />
          <span className="kbd">esc</span>
        </div>

        {/* What a question is about (only once there is one to ask) */}
        {assistant.available && text && (
          <div
            role="radiogroup"
            aria-label={t('shell.palette.scopeLabel')}
            data-palette-scopes
            className="flex items-center gap-1.5 border-b border-[var(--border-subtle)] px-4 py-2"
          >
            <span className="mr-1 text-caption text-[var(--text-tertiary)]">{t('shell.palette.scopeLabel')}</span>
            {scopes.map((s) => (
              <button
                key={s}
                type="button"
                role="radio"
                aria-checked={scope === s}
                onClick={() => setScope(s)}
                className={`h-6 rounded-full border px-2.5 text-caption transition-colors duration-[120ms] ${
                  scope === s
                    ? 'border-[var(--border-strong)] bg-[var(--bg-hover)] font-medium text-[var(--text-primary)]'
                    : 'border-[var(--border-default)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                }`}
              >
                {t(`shell.palette.scope.${s}`)}
              </button>
            ))}
          </div>
        )}

        {/* Results */}
        <div ref={listRef} className="nx-scroll-quiet max-h-[min(56vh,440px)] overflow-y-auto p-1.5">
          {ordered.length === 0 ? (
            <div className="px-4 py-12 text-center text-small text-[var(--text-tertiary)]">
              {t('shell.palette.noMatches')} <span className="font-medium text-[var(--text-primary)]">“{query}”</span>
            </div>
          ) : (
            grouped.map(({ group, items }) => (
              <div key={group.id} className="pb-1">
                <div className="px-2.5 pb-1 pt-2 text-caption font-medium text-[var(--text-tertiary)]">
                  {t(group.label)}
                </div>
                {items.map((c) => {
                  const idx = ordered.indexOf(c)
                  const isHot = idx === highlight
                  const Icon = c.icon
                  const hint = hintOf(c)
                  return (
                    <button
                      key={c.id}
                      type="button"
                      data-idx={idx}
                      data-command={c.id}
                      onMouseMove={() => {
                        if (!isHot) setHighlight(idx)
                      }}
                      onClick={() => run(c)}
                      className={`flex h-10 w-full items-center gap-3 rounded-[var(--radius-md)] px-2.5 text-left text-small ${
                        isHot ? 'bg-[var(--bg-hover)] text-[var(--text-primary)]' : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      <Icon
                        className={`h-4 w-4 flex-shrink-0 ${isHot ? 'text-[var(--text-primary)]' : 'text-[var(--text-tertiary)]'}`}
                        strokeWidth={1.75}
                      />
                      <span className="flex-1 truncate">{labelOf(c)}</span>
                      {hint && <span className="truncate text-caption text-[var(--text-tertiary)]">{hint}</span>}
                      {c.group === 'ask' && (
                        <Kbd mod className="flex-shrink-0">
                          ↵
                        </Kbd>
                      )}
                      {isHot && <ArrowRight className="h-3.5 w-3.5 text-[var(--text-tertiary)]" />}
                    </button>
                  )
                })}
              </div>
            ))
          )}
        </div>

        {/* Footer */}
        <div className="flex h-10 items-center justify-between gap-4 border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-4 text-caption text-[var(--text-tertiary)]">
          <div className="flex items-center gap-4">
            <span className="inline-flex items-center gap-1.5">
              <span className="kbd">↑↓</span> {t('shell.palette.navigate')}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="kbd">↵</span> {t('shell.palette.select')}
            </span>
          </div>
          <Kbd mod>K</Kbd>
        </div>
      </div>
    </div>,
    document.body,
  )
}
