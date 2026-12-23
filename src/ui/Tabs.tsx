import { useId, useState, type ReactNode } from 'react'
import { LayoutGroup, motion } from 'framer-motion'
import { spring } from './motion'
import { OverflowChevron } from './OverflowHint'
import { useOverflowEdges } from './useOverflowEdges'

export interface TabItem {
  id: string
  label: string
  count?: number
  /** 14–16 px lucide glyph before the label. */
  icon?: ReactNode
  /** id of the tabpanel this tab controls (aria-controls). */
  controls?: string
}

interface TabsProps {
  tabs: TabItem[]
  activeTab?: string
  onChange?: (tabId: string) => void
  className?: string
  /**
   * `segmented` (default) — quiet track, for switching views of the same data.
   * `underline` — page-level tabs under a PageHeader: a hairline with a 2 px
   * accent rule under the active tab. For tabs that are routes, use `TabNav`.
   */
  variant?: 'segmented' | 'underline'
  /** Accessible name for the tab list. */
  'aria-label'?: string
  /** Stretch the tabs to share the full width equally (auth panels, narrow sheets). */
  fullWidth?: boolean
  /** `segmented` only: `sm` 28 px (default) or `md` 32 px tall. */
  size?: 'sm' | 'md'
}

/**
 * Tabs — the active indicator slides between tabs (shared layoutId, snappy
 * spring), scoped per instance so two Tabs on a page never steal each
 * other's indicator. Arrow keys / Home / End move between tabs. When the
 * tabs do not fit (a phone), the list scrolls sideways and a chevron marks
 * the clipped edge.
 */
export default function Tabs({
  tabs,
  activeTab,
  onChange,
  className = '',
  variant = 'segmented',
  'aria-label': ariaLabel,
  fullWidth = false,
  size = 'sm',
}: TabsProps) {
  const [internalActive, setInternalActive] = useState(tabs[0]?.id)
  const active = activeTab ?? internalActive
  const group = useId()
  const underline = variant === 'underline'
  const row = useOverflowEdges<HTMLDivElement>()
  const surface = underline ? 'var(--bg-panel)' : 'var(--bg-tertiary)'

  const handleChange = (tabId: string) => {
    setInternalActive(tabId)
    onChange?.(tabId)
  }

  const onKeyDown = (e: React.KeyboardEvent, index: number) => {
    let nextIndex: number | null = null
    if (e.key === 'ArrowRight') nextIndex = (index + 1) % tabs.length
    else if (e.key === 'ArrowLeft') nextIndex = (index + tabs.length - 1) % tabs.length
    else if (e.key === 'Home') nextIndex = 0
    else if (e.key === 'End') nextIndex = tabs.length - 1
    if (nextIndex === null) return
    e.preventDefault()
    const next = tabs.at(nextIndex)
    if (!next) return
    handleChange(next.id)
    const el = e.currentTarget.parentElement?.querySelector<HTMLElement>(`[data-tab-id="${CSS.escape(next.id)}"]`)
    el?.focus()
  }

  return (
    <LayoutGroup id={group}>
      <div
        data-tabs-frame
        className={`relative min-w-0 max-w-full max-sm:!basis-full ${underline || fullWidth ? 'flex w-full' : 'inline-flex'} ${underline ? '' : 'overflow-hidden rounded-control'}`}
      >
        {row.start && <OverflowChevron side="start" surface={surface} onClick={() => row.nudge(-1)} />}
        {row.end && <OverflowChevron side="end" surface={surface} onClick={() => row.nudge(1)} />}
        <div
          ref={row.ref}
          role="tablist"
          aria-label={ariaLabel}
          className={
            underline
              ? `nx-scroll-quiet flex w-full items-center gap-6 border-b border-[var(--border-default)] overflow-x-auto ${className}`
              : `nx-scroll-quiet ${fullWidth ? 'flex w-full' : 'inline-flex max-w-full'} items-center gap-0.5 overflow-x-auto rounded-control bg-[var(--bg-tertiary)] p-0.5 ${className}`
          }
        >
          {tabs.map((tab, i) => {
            const isActive = active === tab.id
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                data-tab-id={tab.id}
                aria-selected={isActive}
                aria-controls={tab.controls}
                tabIndex={isActive ? 0 : -1}
                onClick={() => handleChange(tab.id)}
                onKeyDown={(e) => onKeyDown(e, i)}
                className={
                  underline
                    ? `relative flex h-10 items-center gap-1.5 whitespace-nowrap text-small font-medium transition-colors duration-micro ease-out cursor-pointer
                     ${fullWidth ? 'flex-1 justify-center' : ''} ${isActive ? 'text-[var(--text-primary)]' : 'text-[var(--text-tertiary)] hover:text-[var(--text-primary)]'}`
                    : `relative flex ${size === 'md' ? 'h-8' : 'h-7'} items-center gap-1.5 whitespace-nowrap rounded-[var(--radius-xs)] px-3 text-small font-medium transition-colors duration-micro ease-out cursor-pointer
                     ${fullWidth ? 'flex-1 justify-center' : ''} ${isActive ? 'text-[var(--text-primary)]' : 'text-[var(--text-tertiary)] hover:text-[var(--text-primary)]'}`
                }
              >
                {isActive &&
                  (underline ? (
                    <motion.span
                      layoutId="tab-underline"
                      transition={spring.snappy}
                      aria-hidden
                      className="absolute inset-x-0 bottom-0 h-[2px] rounded-t-[1px] bg-[var(--color-accent)]"
                    />
                  ) : (
                    <motion.span
                      layoutId="tab-active"
                      transition={spring.snappy}
                      aria-hidden
                      className="absolute inset-0 rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-primary)]"
                    />
                  ))}
                {tab.icon && (
                  <span aria-hidden className="relative inline-flex [&>svg]:h-4 [&>svg]:w-4">
                    {tab.icon}
                  </span>
                )}
                <span className="relative">{tab.label}</span>
                {tab.count !== undefined && (
                  <span
                    className={`relative text-caption leading-none tabular-nums ${
                      isActive ? 'text-[var(--text-secondary)]' : 'text-[var(--text-tertiary)]'
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            )
          })}
        </div>
      </div>
    </LayoutGroup>
  )
}
