import { useId, type ReactNode } from 'react'
import { LayoutGroup, motion } from 'framer-motion'
import { NavLink } from 'react-router-dom'
import { spring } from './motion'
import { OverflowChevron } from './OverflowHint'
import { useOverflowEdges } from './useOverflowEdges'

export interface TabNavItem {
  /** Route this tab opens. */
  to: string
  label: string
  /** Match the route exactly (use for an index route such as `/`). */
  end?: boolean
  count?: number
  /** 14–16 px lucide glyph before the label. */
  icon?: ReactNode
  'data-testid'?: string
}

export interface TabNavProps {
  items: TabNavItem[]
  /** Accessible name for the navigation landmark. */
  'aria-label': string
  className?: string
}

/**
 * TabNav — a page-level tab bar whose tabs are routes. Same look as
 * `<Tabs variant="underline">` (hairline, a 2 px accent rule that slides to the
 * current tab) but built from links inside a `nav`, so each tab has a URL, opens in a
 * new tab on middle-click and is announced as the current page. Use `Tabs`
 * when the tabs switch content in place. A chevron marks a clipped edge when
 * the tabs do not fit and the bar scrolls sideways.
 *
 *   <TabNav aria-label={t('hub.report')} items={[
 *     { to: '/reports', label: t('…reports'), end: true },
 *     { to: '/reports/library', label: t('…index') },
 *   ]} />
 */
export default function TabNav({ items, 'aria-label': ariaLabel, className = '' }: TabNavProps) {
  const row = useOverflowEdges<HTMLElement>()
  const group = useId()
  return (
    <LayoutGroup id={group}>
      <div className={`relative border-b border-[var(--border-default)] ${className}`}>
        {row.start && <OverflowChevron side="start" onClick={() => row.nudge(-1)} />}
        {row.end && <OverflowChevron side="end" onClick={() => row.nudge(1)} />}
        <nav
          ref={row.ref}
          aria-label={ariaLabel}
          className="nx-scroll-quiet -mb-px flex items-center gap-6 overflow-x-auto"
        >
          {items.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              data-testid={item['data-testid']}
              className={({ isActive }) =>
                `relative flex h-10 flex-shrink-0 items-center gap-1.5 whitespace-nowrap text-small font-medium transition-colors duration-micro ease-out ${
                  isActive
                    ? 'text-[var(--text-primary)]'
                    : 'text-[var(--text-tertiary)] hover:text-[var(--text-primary)]'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <motion.span
                      layoutId="tabnav-underline"
                      transition={spring.snappy}
                      aria-hidden
                      className="absolute inset-x-0 bottom-0 h-[2px] rounded-t-[1px] bg-[var(--color-accent)]"
                    />
                  )}
                  {item.icon && (
                    <span aria-hidden className="inline-flex [&>svg]:h-4 [&>svg]:w-4">
                      {item.icon}
                    </span>
                  )}
                  <span>{item.label}</span>
                  {item.count !== undefined && (
                    <span className="text-caption leading-none tabular-nums text-[var(--text-tertiary)]">
                      {item.count}
                    </span>
                  )}
                </>
              )}
            </NavLink>
          ))}
        </nav>
      </div>
    </LayoutGroup>
  )
}
