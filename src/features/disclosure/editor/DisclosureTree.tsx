import { useEffect, useId, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { useTranslation } from 'react-i18next'
import { CheckCircle2, ChevronDown, Circle, CircleDot, List, Search, X } from 'lucide-react'
import { collapseMotion, overlayVariants, sheetVariants, spring, transition } from '../../../ui/motion'
import { Button, Input } from '../../../ui'
import { sectionLabel, subsectionLabel } from '../../../components/value-entry/labels'
import type { DisclosureTreeSubsection } from './model'

export type { DisclosureTreeSubsection } from './model'

export interface DisclosureTreeProps {
  subsections: DisclosureTreeSubsection[]
  activeSubsectionId: string | null
  onSelect: (id: string) => void
  /** Reading mode: hide the rail and offer a "Contents" drawer instead. */
  readingMode?: boolean
  /** `desktop` (rail ≥ lg) or `inline` (inside the mobile shell). */
  variant?: 'desktop' | 'inline'
}

interface Group {
  section: string
  sectionZh: string | null
  items: DisclosureTreeSubsection[]
  done: number
  total: number
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * Left-rail navigation for the disclosure editor: sections group
 * subsections; each row shows a status glyph, code, name, "M/N" and a thin
 * progress bar. The active row carries a sliding indicator (shared layout).
 */
export default function DisclosureTree({
  subsections,
  activeSubsectionId,
  onSelect,
  readingMode = false,
  variant = 'desktop',
}: DisclosureTreeProps) {
  const { t } = useTranslation()
  const [query, setQuery] = useState('')
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const [drawerOpen, setDrawerOpen] = useState(false)
  const layoutGroup = useId()

  // Keep the active row in view when the selection comes from elsewhere
  // (deep link, keyboard navigation in the document).
  useEffect(() => {
    if (!activeSubsectionId) return
    document
      .querySelector(`[data-testid="tree-item-${CSS.escape(activeSubsectionId)}"]`)
      ?.scrollIntoView({ block: 'nearest' })
  }, [activeSubsectionId])

  const groups = useMemo<Group[]>(() => {
    const q = query.trim().toLowerCase()
    const matches = (s: DisclosureTreeSubsection) =>
      [
        s.label,
        s.code,
        s.section,
        subsectionLabel(t, s.label, s.labelZh),
        sectionLabel(t, s.section, s.sectionZh),
      ].some((x) => x.toLowerCase().includes(q))
    const map = new Map<string, DisclosureTreeSubsection[]>()
    for (const s of q ? subsections.filter(matches) : subsections)
      map.set(s.section, [...(map.get(s.section) ?? []), s])
    return Array.from(map, ([section, items]) => ({
      section,
      sectionZh: items.find((s) => s.sectionZh)?.sectionZh ?? null,
      items,
      done: items.reduce((a, s) => a + s.completed, 0),
      total: items.reduce((a, s) => a + s.total, 0),
    }))
  }, [subsections, query, t])

  const toggle = (section: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (next.has(section)) next.delete(section)
      else next.add(section)
      return next
    })

  const body = (closeDrawer?: () => void) => (
    <>
      <div className="border-b border-[var(--border-subtle)] p-3">
        <Input
          type="search"
          size="sm"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('disclosureEditor.tree.search')}
          aria-label={t('disclosureEditor.tree.search')}
          icon={<Search aria-hidden />}
        />
      </div>
      <nav className="flex-1 overflow-y-auto py-2" aria-label={t('disclosureEditor.tree.aria')}>
        {groups.length === 0 && (
          <p className="px-4 py-6 text-caption text-[var(--text-tertiary)]">
            {t('disclosureEditor.tree.noMatch', { query })}
          </p>
        )}
        {groups.map((group) => (
          <TreeGroup
            key={group.section}
            group={group}
            collapsed={!query && collapsed.has(group.section)}
            onToggle={() => toggle(group.section)}
            activeId={activeSubsectionId}
            layoutGroup={layoutGroup}
            onSelect={(id) => {
              onSelect(id)
              closeDrawer?.()
            }}
          />
        ))}
      </nav>
    </>
  )

  if (readingMode) {
    return (
      <>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => setDrawerOpen((o) => !o)}
          aria-label={t('disclosureEditor.tree.openContents')}
          aria-expanded={drawerOpen}
          icon={<List className="h-3.5 w-3.5" aria-hidden />}
          className="no-print absolute left-4 top-4 z-20 shadow-[var(--shadow-raised)]"
        >
          {t('disclosureEditor.tree.contents')}
        </Button>
        <AnimatePresence>
          {drawerOpen && (
            <>
              <motion.div
                key="scrim"
                role="presentation"
                onClick={() => setDrawerOpen(false)}
                variants={overlayVariants}
                initial="hidden"
                animate="visible"
                exit="exit"
                className="no-print absolute inset-0 z-30 bg-[var(--bg-overlay)]"
              />
              <motion.aside
                key="drawer"
                variants={sheetVariants('left')}
                initial="hidden"
                animate="visible"
                exit="exit"
                className="no-print absolute bottom-0 left-0 top-0 z-40 flex w-[288px] flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-elevated)] shadow-[var(--shadow-overlay)]"
                aria-label={t('disclosureEditor.tree.contents')}
              >
                <div className="flex h-11 items-center justify-between border-b border-[var(--border-subtle)] px-3">
                  <span className="text-small font-semibold text-[var(--text-primary)]">
                    {t('disclosureEditor.tree.contents')}
                  </span>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setDrawerOpen(false)}
                    aria-label={t('common.close')}
                    icon={<X className="h-4 w-4" aria-hidden />}
                  />
                </div>
                {body(() => setDrawerOpen(false))}
              </motion.aside>
            </>
          )}
        </AnimatePresence>
      </>
    )
  }

  if (variant === 'inline') {
    return (
      <aside
        className="flex h-full w-full flex-col bg-[var(--bg-primary)]"
        aria-label={t('disclosureEditor.tree.aria')}
      >
        {body()}
      </aside>
    )
  }

  return (
    <aside
      className="hidden min-h-0 w-[264px] flex-shrink-0 flex-col self-stretch border-r border-[var(--border-subtle)] bg-[var(--bg-subtle)] lg:flex"
      aria-label={t('disclosureEditor.tree.aria')}
    >
      {body()}
    </aside>
  )
}

function TreeGroup({
  group,
  collapsed,
  onToggle,
  activeId,
  onSelect,
  layoutGroup,
}: {
  group: Group
  layoutGroup: string
  collapsed: boolean
  onToggle: () => void
  activeId: string | null
  onSelect: (id: string) => void
}) {
  const { t } = useTranslation()
  return (
    <div className="mb-1.5">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={!collapsed}
        className="flex h-9 w-full items-center justify-between gap-2 px-3 text-left transition-colors duration-micro hover:bg-[var(--bg-hover)]"
      >
        <span className="flex min-w-0 items-center gap-1.5">
          <motion.span
            animate={{ rotate: collapsed ? -90 : 0 }}
            transition={transition.fast}
            className="flex-shrink-0 text-[var(--text-tertiary)]"
          >
            <ChevronDown className="h-3.5 w-3.5" aria-hidden />
          </motion.span>
          <span className="truncate text-caption font-semibold text-[var(--text-primary)]">
            {sectionLabel(t, group.section, group.sectionZh)}
          </span>
        </span>
        <span className="flex-shrink-0 text-caption tabular-nums text-[var(--text-tertiary)]">
          {group.done}/{group.total}
        </span>
      </button>
      <AnimatePresence initial={false}>
        {!collapsed && (
          <motion.ul {...collapseMotion}>
            {group.items.map((item) => {
              const active = item.id === activeId
              const pct = item.total > 0 ? (item.completed / item.total) * 100 : 0
              const name = subsectionLabel(t, item.label, item.labelZh).replace(
                new RegExp(`^${escapeRe(item.code)}\\s*[:·-]?\\s*`, 'i'),
                '',
              )
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => onSelect(item.id)}
                    data-testid={`tree-item-${item.id}`}
                    aria-current={active ? 'true' : undefined}
                    className={`relative w-full py-1.5 pl-4 pr-3 text-left outline-none transition-colors duration-micro focus-visible:bg-[var(--bg-hover)] ${
                      active
                        ? 'text-[var(--text-primary)]'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId={`${layoutGroup}-active`}
                        transition={spring.snappy}
                        aria-hidden
                        className="absolute inset-y-0.5 left-1.5 right-1.5 rounded-[var(--radius-sm)] bg-[var(--bg-panel)] shadow-[var(--shadow-card)]"
                      />
                    )}
                    <span className="relative flex min-w-0 items-center gap-2">
                      <StatusGlyph completed={item.completed} total={item.total} />
                      <span className="flex-shrink-0 font-mono text-caption font-semibold text-[var(--text-tertiary)]">
                        {item.code}
                      </span>
                      <span className="flex-1 truncate text-caption" title={name}>
                        {name}
                      </span>
                      <span className="flex-shrink-0 text-caption tabular-nums text-[var(--text-tertiary)]">
                        {item.completed}/{item.total}
                      </span>
                    </span>
                    <span
                      className="relative ml-[22px] mt-1 block h-[3px] overflow-hidden rounded-full bg-[var(--bg-tertiary)]"
                      aria-hidden
                    >
                      <motion.span
                        className={`block h-full rounded-full ${pct >= 100 ? 'bg-[var(--status-success)]' : 'bg-[var(--color-signal)]'}`}
                        initial={false}
                        animate={{ width: `${pct}%` }}
                        transition={spring.gentle}
                      />
                    </span>
                  </button>
                </li>
              )
            })}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  )
}

function StatusGlyph({ completed, total }: { completed: number; total: number }) {
  if (total > 0 && completed >= total)
    return <CheckCircle2 className="h-3.5 w-3.5 flex-shrink-0 text-[var(--status-success)]" aria-hidden />
  if (completed > 0) return <CircleDot className="h-3.5 w-3.5 flex-shrink-0 text-[var(--color-signal)]" aria-hidden />
  return <Circle className="h-3.5 w-3.5 flex-shrink-0 text-[var(--text-quaternary)]" aria-hidden />
}
