import { Link, useLocation } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { isFocusRoute, type ResolvedLink } from '../shell/navigation'
import { useCurrentHub, type HubLinkState } from '../shell/shellContext'
import { useAnomalyBadge, useNavBadges, type NavBadges } from './useNavBadges'
import { OverflowChevron } from '../../ui/OverflowHint'
import { useOverflowEdges } from '../../ui/useOverflowEdges'

/**
 * HubTabs — the shared header of a destination: a router-link tab bar above
 * the page (the look of the kit's `TabNav`; built here because the current
 * tab comes from the hub match, not the URL alone, and every link carries the
 * hub in its router state), and, for a tab that groups a few pages, a second row of links.
 * Pages keep their own URLs and their own title; this only says where in the
 * destination you are and what sits next to it.
 *
 * Renders nothing when there is nothing to switch to (one tab, no group) or
 * on pages that take the whole work surface (editors, readers).
 */
export default function HubTabs() {
  const { t } = useTranslation()
  const { pathname } = useLocation()
  const hub = useCurrentHub()
  const base = useNavBadges()
  const wantsAnomalies =
    !!hub && hub.destination.tabs.some((tab) => [tab, ...tab.links].some((l) => l.badge === 'anomalies'))
  const anomalies = useAnomalyBadge(wantsAnomalies)
  // On a phone both rows scroll sideways; a chevron marks the clipped edge.
  const tabRow = useOverflowEdges<HTMLElement>()
  const linkRow = useOverflowEdges<HTMLElement>()

  if (!hub || isFocusRoute(pathname)) return null
  const { destination, tab, link } = hub
  const showTabs = destination.tabs.length > 1
  const showLinks = tab.links.length > 1
  if (!showTabs && !showLinks) return null

  const badges: NavBadges = { ...base, anomalies }
  const state: HubLinkState = { hub: destination.key }
  const groupCount = (links: ResolvedLink[]) => links.reduce((n, l) => n + (l.badge ? (badges[l.badge] ?? 0) : 0), 0)

  return (
    <div data-hub={destination.key} className="flex-shrink-0 border-b border-[var(--border-default)]">
      <div className="mx-auto w-full max-w-[1440px] px-4 sm:px-6 lg:px-10">
        {showTabs && (
          <div className="relative">
            {tabRow.start && <OverflowChevron side="start" onClick={() => tabRow.nudge(-1)} />}
            {tabRow.end && <OverflowChevron side="end" onClick={() => tabRow.nudge(1)} />}
            <nav
              ref={tabRow.ref}
              aria-label={t('shell.hub.tabs', { name: t(destination.label) })}
              className="nx-scroll-quiet -mb-px flex items-center gap-6 overflow-x-auto"
            >
              {destination.tabs.map((item) => {
                const active = item.id === tab.id
                const count = item.links.length ? groupCount(item.links) : item.badge ? (badges[item.badge] ?? 0) : 0
                return (
                  <Link
                    key={item.id}
                    to={item.path}
                    state={state}
                    aria-current={active ? 'page' : undefined}
                    data-hub-tab={item.id}
                    className={`relative flex h-10 flex-shrink-0 items-center gap-1.5 whitespace-nowrap text-small font-medium transition-colors duration-micro ease-out ${
                      active
                        ? 'text-[var(--text-primary)] after:absolute after:inset-x-0 after:bottom-0 after:h-[2px] after:rounded-t-[1px] after:bg-[var(--color-accent)]'
                        : 'text-[var(--text-tertiary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {t(item.label)}
                    {count > 0 && <Count value={count} />}
                  </Link>
                )
              })}
            </nav>
          </div>
        )}
        {showLinks && (
          <div className="relative">
            {linkRow.start && <OverflowChevron side="start" onClick={() => linkRow.nudge(-1)} />}
            {linkRow.end && <OverflowChevron side="end" onClick={() => linkRow.nudge(1)} />}
            <nav
              ref={linkRow.ref}
              aria-label={t('shell.hub.pages', { name: t(tab.label) })}
              className={`nx-scroll-quiet flex items-center gap-1 overflow-x-auto py-2 ${showTabs ? 'border-t border-[var(--border-subtle)]' : ''}`}
            >
              {tab.links.map((item) => {
                const active = item.id === link?.id
                const count = item.badge ? (badges[item.badge] ?? 0) : 0
                return (
                  <Link
                    key={item.id}
                    to={item.path}
                    state={state}
                    aria-current={active ? 'page' : undefined}
                    data-hub-link={item.id}
                    className={`flex h-7 flex-shrink-0 items-center gap-1.5 whitespace-nowrap rounded-control px-2.5 text-small transition-colors duration-micro ease-out ${
                      active
                        ? 'bg-[var(--nav-active-bg)] font-medium text-[var(--text-primary)]'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {t(item.label)}
                    {count > 0 && <Count value={count} />}
                  </Link>
                )
              })}
            </nav>
          </div>
        )}
      </div>
    </div>
  )
}

function Count({ value }: { value: number }) {
  return (
    <span className="text-caption tabular-nums text-[var(--text-tertiary)]" data-nav-count>
      {value > 99 ? '99+' : value}
    </span>
  )
}
