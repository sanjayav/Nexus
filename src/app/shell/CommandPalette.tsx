import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Search, ArrowRight, BookMarked, Clock } from 'lucide-react'
import { useAuth } from '../../lib/session'
import { resolveRole } from '../../lib/rbac'
import { frameworkName, getActiveFrameworks } from '../../lib/frameworks'
import { useColorMode } from '../../ui/theme'
import { COMMANDS, GROUP_KEYS, readRecent, type Command, type RecentEntry } from './commands'

export default function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, i18n } = useTranslation()
  const isZh = i18n.language?.startsWith('zh')
  const navigate = useNavigate()
  const { user, logout } = useAuth()
  const role = resolveRole(user)
  const [query, setQuery] = useState('')
  const [highlight, setHighlight] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  const { resolvedColorMode, setColorMode } = useColorMode()
  const toggleTheme = () => setColorMode(resolvedColorMode === 'dark' ? 'light' : 'dark')

  // Read recent nav on open so the list is always fresh.
  const [recent, setRecent] = useState<RecentEntry[]>(() => readRecent())
  useEffect(() => {
    if (open) setRecent(readRecent())
  }, [open])

  // Build the framework commands lazily; the catalog is small enough to map every render.
  const frameworkCommands: Command[] = useMemo(() => {
    return getActiveFrameworks().map((f) => ({
      id: `fw-${f.id}`,
      label: frameworkName(f, isZh ? 'zh' : 'en'),
      hint: f.code,
      icon: BookMarked,
      group: 'Frameworks' as const,
      keywords: `${f.code} ${f.name} ${f.body} ${f.coverage.join(' ')}`,
      run: (c) => c.navigate(`/reports?framework=${encodeURIComponent(f.id)}`),
    }))
  }, [isZh])

  const recentCommands: Command[] = useMemo(() => {
    return recent.map((r, i) => ({
      id: `recent-${i}-${r.path}`,
      label: r.label,
      hint: r.path,
      icon: Clock,
      group: 'Recent' as const,
      run: (c) => c.navigate(r.path),
    }))
  }, [recent])

  const allCommands = useMemo(
    () => [...COMMANDS, ...frameworkCommands, ...recentCommands],
    [frameworkCommands, recentCommands],
  )

  const visible = useMemo(() => {
    return allCommands.filter((c) => !c.roles || c.roles.includes(role))
  }, [allCommands, role])

  // Localised label/hint. Static commands translate by id; recent entries
  // store the English label, so map them back to their command when possible.
  const labelOf = (c: Command): string => {
    if (c.group === 'Frameworks') return c.label
    if (c.group === 'Recent') {
      const src = COMMANDS.find((x) => x.label === c.label)
      return src ? t(`shell.palette.cmd.${src.id}`, { defaultValue: src.label }) : c.label
    }
    return t(`shell.palette.cmd.${c.id}`, { defaultValue: c.label })
  }
  const hintOf = (c: Command): string | undefined =>
    c.hint && c.group === 'System' ? t(`shell.palette.hint.${c.id}`, { defaultValue: c.hint }) : c.hint

  const filtered = useMemo(() => {
    if (!query.trim()) return visible
    const q = query.toLowerCase()
    return visible.filter(
      (c) =>
        c.label.toLowerCase().includes(q) ||
        labelOf(c).toLowerCase().includes(q) ||
        (c.hint ?? '').toLowerCase().includes(q) ||
        (c.keywords ?? '').toLowerCase().includes(q) ||
        c.group.toLowerCase().includes(q) ||
        t(GROUP_KEYS[c.group]).toLowerCase().includes(q),
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, query, i18n.language])

  // Render groups in a deliberate order so Recent sits at the top when empty query.
  const groupOrder: Command['group'][] = ['Recent', 'Go to', 'Frameworks', 'Actions', 'System']
  const grouped = useMemo(() => {
    const m = new Map<string, Command[]>()
    for (const c of filtered) {
      const arr = m.get(c.group) ?? []
      arr.push(c)
      m.set(c.group, arr)
    }
    return groupOrder.flatMap((g) => {
      const items = m.get(g)
      return items && items.length ? [[g, items] as const] : []
    })
  }, [filtered])

  useEffect(() => {
    if (open) {
      setQuery('')
      setHighlight(0)
      requestAnimationFrame(() => inputRef.current?.focus())
    }
  }, [open])

  useEffect(() => {
    setHighlight(0)
  }, [query])

  const run = (c: Command) => {
    c.run({ navigate, toggleTheme, logout })
    onClose()
  }

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setHighlight((h) => Math.min(filtered.length - 1, h + 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setHighlight((h) => Math.max(0, h - 1))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      const c = filtered[highlight]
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
            placeholder={t('shell.palette.placeholder')}
            aria-label={t('shell.palette.placeholder')}
            className="flex-1 bg-transparent text-[15px] text-[var(--text-primary)] outline-none placeholder:text-[var(--text-tertiary)] focus-visible:outline-none"
          />
          <span className="kbd">esc</span>
        </div>

        {/* Results */}
        <div ref={listRef} className="nx-scroll-quiet max-h-[min(56vh,440px)] overflow-y-auto p-1.5">
          {filtered.length === 0 ? (
            <div className="px-4 py-12 text-center text-small text-[var(--text-tertiary)]">
              {t('shell.palette.noMatches')} <span className="font-medium text-[var(--text-primary)]">“{query}”</span>
            </div>
          ) : (
            grouped.map(([group, items]) => (
              <div key={group} className="pb-1">
                <div className="px-2.5 pb-1 pt-2 text-caption font-medium text-[var(--text-tertiary)]">
                  {t(GROUP_KEYS[group])}
                </div>
                {items.map((c) => {
                  const idx = filtered.indexOf(c)
                  const isHot = idx === highlight
                  const Icon = c.icon
                  return (
                    <button
                      key={c.id}
                      type="button"
                      data-idx={idx}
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
                      {c.hint && <span className="truncate text-caption text-[var(--text-tertiary)]">{hintOf(c)}</span>}
                      {c.kbd && <span className="kbd">{c.kbd}</span>}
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
          <span className="inline-flex items-center gap-1">
            <span className="kbd">⌘</span>
            <span className="kbd">K</span>
          </span>
        </div>
      </div>
    </div>,
    document.body,
  )
}
