import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronDown, ChevronsUpDown, LogOut, PanelLeftClose, PanelLeftOpen, Settings, SunMoon } from 'lucide-react'
import { useAuth } from '../../lib/session'
import { hasPermission, resolvePermissions, resolveRole, ROLE_CATALOG } from '../../lib/rbac'
import { roleDisplayName } from '../../lib/roles'
import { systemRole } from '../../../shared/access'
import { NAV, ADMIN_TRAY, canSee, type NavGroup, type NavItem } from './navigation'
import SetupGuide from './SetupGuide'
import { useAssignments, useMyAssignments, useOrgBrand } from '../../lib/queries'
import { useAnomalyScan } from '../../features/analytics/anomalies/queries'
import { useFramework } from '../../lib/frameworks'
import { isOpenAssignment } from '../../lib/journey'
import { collapseMotion, spring } from '../../ui/motion'
import Avatar from '../../ui/Avatar'
import Tooltip from '../../ui/Tooltip'
import Menu from '../../ui/Menu'
import BrandLockup, { NexusMark } from '../../ui/BrandLockup'
import { useColorMode } from '../../ui/theme'

const STORE_KEY = 'aeiforo_sidebar_open'
const ADMIN_OPEN_KEY = 'aeiforo_sidebar_admin_open'

interface SidebarProps {
  collapsed: boolean
  onToggle: () => void
}

/**
 * The SetupChecklistCard (features/onboarding) paints with the on-ink
 * `--sidebar-*` tokens. The sidebar now sits on the light canvas, so map
 * those tokens to the canvas navigation palette inside this subtree.
 */
const NAV_SCOPE = {
  '--sidebar-fg': 'var(--nav-fg-strong)',
  '--sidebar-fg-muted': 'var(--nav-fg-muted)',
  '--sidebar-fg-subtle': 'var(--nav-fg-muted)',
  '--sidebar-hover-bg': 'var(--nav-hover-bg)',
  '--sidebar-divider': 'var(--nav-divider)',
  '--sidebar-accent': 'var(--color-signal)',
  '--sidebar-active-bg': 'var(--nav-active-bg)',
  '--sidebar-badge-bg': 'var(--nav-badge-bg)',
  '--sidebar-badge-fg': 'var(--nav-badge-fg)',
  '--sidebar-warn': 'var(--status-warning)',
  '--sidebar-warn-bg': 'var(--status-warning-soft)',
} as CSSProperties

/**
 * Sidebar — sits directly on the canvas (no fill of its own), Linear/Mistral
 * style: organisation header, grouped navigation with quiet sentence-case
 * group labels, an admin group, the setup guide, the signed-in user and the
 * partner credit line. One sliding active pill (layoutId) per mode.
 */
export default function Sidebar({ collapsed, onToggle }: SidebarProps) {
  const { t, i18n } = useTranslation()
  const location = useLocation()
  const { user } = useAuth()
  const role = resolveRole(user)
  // The footer names the user's own role (a board signatory is not "Auditor",
  // even though the board shares the auditor's navigation).
  const primary = (user as { primaryRole?: string | null } | null)?.primaryRole ?? null
  const ownRole = primary && systemRole(primary) ? { slug: primary, name: systemRole(primary)?.name ?? primary } : null
  const zh = i18n.language.startsWith('zh')
  const badges = useBadges()
  const brand = useOrgBrand()

  // Work out which section the current route belongs to.
  const activeKey = useMemo(() => {
    for (const g of NAV) {
      if (g.items.some((it) => isMatch(location.pathname, it.path))) return g.key
    }
    if (ADMIN_TRAY.some((it) => isMatch(location.pathname, it.path))) return 'admin'
    return 'work'
  }, [location.pathname])

  // Expanded-section state: start with the active one open, others closed.
  const [openSet, setOpenSet] = useState<Set<string>>(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(STORE_KEY) ?? 'null')
      if (Array.isArray(stored)) return new Set(stored)
    } catch {
      /* ignore */
    }
    return new Set(NAV.map((g) => g.key))
  })
  useEffect(() => {
    setOpenSet((prev) => {
      if (prev.has(activeKey)) return prev
      const next = new Set(prev)
      next.add(activeKey)
      return next
    })
  }, [activeKey])
  useEffect(() => {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(Array.from(openSet)))
    } catch {
      /* ignore */
    }
  }, [openSet])

  const toggleSection = (k: string) =>
    setOpenSet((prev) => {
      const next = new Set(prev)
      if (next.has(k)) next.delete(k)
      else next.add(k)
      return next
    })

  // Admin group — collapsed by default. Auto-opens when the route is under it.
  const [adminOpen, setAdminOpen] = useState<boolean>(() => {
    try {
      return localStorage.getItem(ADMIN_OPEN_KEY) === '1'
    } catch {
      return false
    }
  })
  useEffect(() => {
    try {
      localStorage.setItem(ADMIN_OPEN_KEY, adminOpen ? '1' : '0')
    } catch {
      /* ignore */
    }
  }, [adminOpen])
  useEffect(() => {
    if (activeKey === 'admin') setAdminOpen(true)
  }, [activeKey])

  const groups = NAV.filter((g) => canSee(role, g.roles))
    .map((g) => ({ g, visibleItems: g.items.filter((it) => canSee(role, it.roles)) }))
    .filter(({ visibleItems }) => visibleItems.length > 0)
  const visibleAdmin = ADMIN_TRAY.filter((it) => canSee(role, it.roles))
  const adminGroup: NavGroup = { key: 'admin', label: 'shell.nav.groups.admin', icon: Settings, items: visibleAdmin }

  return (
    <aside
      style={NAV_SCOPE}
      className={`${collapsed ? 'w-[var(--sidebar-w-collapsed)]' : 'w-[var(--sidebar-w)]'} relative flex h-full flex-shrink-0 flex-col
        bg-[var(--bg-app)] text-[var(--nav-fg)] transition-[width] duration-[240ms] ease-[var(--ease-out)]`}
    >
      {/* Organisation header + collapse */}
      <div
        className={`flex h-[52px] flex-shrink-0 items-center ${collapsed ? 'justify-center px-0' : 'gap-2 pl-4 pr-2'}`}
      >
        {collapsed ? (
          <Tooltip content={brand.name} side="right">
            <span className="inline-flex rounded-[7px]">
              <Avatar name={brand.name} shape="square" size="md" />
            </span>
          </Tooltip>
        ) : (
          <>
            <Avatar name={brand.name} shape="square" size="sm" />
            <div className="min-w-0 flex-1">
              <p
                className="truncate text-small font-semibold leading-tight text-[var(--nav-fg-strong)]"
                title={brand.name}
              >
                {brand.name}
              </p>
            </div>
            <Tooltip content={t('shell.sidebar.collapse')} side="right">
              <button
                type="button"
                onClick={onToggle}
                aria-label={t('shell.sidebar.collapse')}
                className="pressable inline-flex h-8 w-8 items-center justify-center rounded-[var(--radius-md)] text-[var(--nav-icon)] transition-colors hover:bg-[var(--nav-hover-bg)] hover:text-[var(--nav-fg-strong)]"
              >
                <PanelLeftClose className="h-4 w-4" strokeWidth={1.75} />
              </button>
            </Tooltip>
          </>
        )}
      </div>

      {/* Navigation */}
      <nav
        aria-label={t('shell.navMenu')}
        className={`nx-scroll-quiet flex-1 overflow-y-auto overflow-x-hidden ${collapsed ? 'px-2' : 'px-2.5'} pb-3 pt-1`}
      >
        {groups.map(({ g, visibleItems }, i) => (
          <NavSection
            key={g.key}
            group={g}
            items={visibleItems}
            collapsed={collapsed}
            expanded={openSet.has(g.key)}
            onToggle={() => toggleSection(g.key)}
            badges={badges}
            pathname={location.pathname}
            isFirst={i === 0}
          />
        ))}
        {visibleAdmin.length > 0 && (
          <NavSection
            group={adminGroup}
            items={visibleAdmin}
            collapsed={collapsed}
            expanded={adminOpen}
            onToggle={() => setAdminOpen((o) => !o)}
            badges={EMPTY_BADGES}
            pathname={location.pathname}
            isFirst={false}
          />
        )}
      </nav>

      {/* Setup guide (setup owners only) */}
      <div className="flex-shrink-0 [&>*]:mx-2.5 [&>*]:mb-2">
        <SetupGuide collapsed={collapsed} />
      </div>

      {/* User + credits + expand */}
      <div
        className={`flex-shrink-0 border-t border-[var(--nav-divider)] ${collapsed ? 'px-2 py-2' : 'px-2.5 pb-3 pt-2'}`}
      >
        <UserRow
          collapsed={collapsed}
          roleName={
            ownRole
              ? roleDisplayName(ownRole, zh)
              : t(`shell.roles.${role}.name`, { defaultValue: ROLE_CATALOG[role].name })
          }
        />
        {collapsed ? (
          <div className="mt-1 flex flex-col items-center gap-1">
            <Tooltip content={t('shell.sidebar.expand')} side="right">
              <button
                type="button"
                onClick={onToggle}
                aria-label={t('shell.sidebar.expand')}
                className="pressable inline-flex h-8 w-8 items-center justify-center rounded-[var(--radius-md)] text-[var(--nav-icon)] transition-colors hover:bg-[var(--nav-hover-bg)] hover:text-[var(--nav-fg-strong)]"
              >
                <PanelLeftOpen className="h-4 w-4" strokeWidth={1.75} />
              </button>
            </Tooltip>
            <Tooltip content={t('ui.brand.lockupLabel')} side="right">
              <span className="inline-flex rounded-[6px] p-1 opacity-80">
                <NexusMark size={18} />
              </span>
            </Tooltip>
          </div>
        ) : (
          <div className="mt-3 px-2">
            <BrandLockup variant="partners" size="sm" stacked />
          </div>
        )}
      </div>
    </aside>
  )
}

/* ─── User row (account menu) ─────────────────────────────────────────── */

function UserRow({ collapsed, roleName }: { collapsed: boolean; roleName: string }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { user, logout } = useAuth()
  const role = resolveRole(user)
  const { resolvedColorMode, setColorMode } = useColorMode()
  const toggleTheme = () => setColorMode(resolvedColorMode === 'dark' ? 'light' : 'dark')
  const name = user?.name ?? user?.email ?? ''

  return (
    <Menu
      side="top"
      align="start"
      width={232}
      className="w-full"
      aria-label={t('shell.sidebar.accountMenu')}
      header={
        <div className="min-w-0">
          <p className="text-caption text-[var(--text-tertiary)]">{t('shell.sidebar.signedInAs')}</p>
          <p className="mt-0.5 truncate text-small font-medium text-[var(--text-primary)]">{user?.email ?? name}</p>
        </div>
      }
      items={[
        ...(canSee(role, ['platform_admin'])
          ? [
              {
                id: 'settings',
                label: t('shell.nav.items.settings'),
                icon: <Settings className="h-4 w-4" />,
                onSelect: () => navigate('/settings'),
              },
            ]
          : []),
        {
          id: 'theme',
          label: t('shell.palette.cmd.sys-theme'),
          icon: <SunMoon className="h-4 w-4" />,
          onSelect: toggleTheme,
        },
        { id: 'sep', separator: true as const },
        { id: 'logout', label: t('nav.logout'), icon: <LogOut className="h-4 w-4" />, onSelect: logout },
      ]}
      trigger={(props) => (
        <button
          type="button"
          {...props}
          title={collapsed ? name : undefined}
          className={`group flex w-full items-center rounded-[var(--radius-md)] text-left transition-colors hover:bg-[var(--nav-hover-bg)] aria-expanded:bg-[var(--nav-hover-bg)]
            ${collapsed ? 'h-10 justify-center' : 'h-11 gap-2.5 px-2'}`}
        >
          <Avatar name={name} size={collapsed ? 'md' : 'sm'} />
          {!collapsed && (
            <>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-small font-medium leading-tight text-[var(--nav-fg-strong)]">
                  {user?.name}
                </span>
                <span className="mt-0.5 block truncate text-caption leading-tight text-[var(--nav-fg-muted)]">
                  {roleName}
                </span>
              </span>
              <ChevronsUpDown className="h-3.5 w-3.5 flex-shrink-0 text-[var(--nav-fg-muted)] opacity-0 transition-opacity group-hover:opacity-100 group-aria-expanded:opacity-100" />
            </>
          )}
        </button>
      )}
    />
  )
}

/* ─── Matching ───────────────────────────────────────────────────────── */

function isMatch(pathname: string, target: string): boolean {
  if (target === '/') return pathname === '/'
  return pathname === target || pathname.startsWith(target + '/')
}

const ALL_PATHS = [...NAV.flatMap((g) => g.items.map((it) => it.path)), ...ADMIN_TRAY.map((it) => it.path)]

/** Active only when no more specific nav item also matches (so /data/evidence
 *  lights "Evidence", not "Data collection" as well). */
function isActivePath(pathname: string, target: string): boolean {
  if (!isMatch(pathname, target)) return false
  return !ALL_PATHS.some((p) => p !== target && p.length > target.length && isMatch(pathname, p))
}

/* ─── Section ────────────────────────────────────────────────────────── */

type BadgeMap = { myTasks: number; reviewQueue: number; approvalQueue: number; anomalies: number }
const EMPTY_BADGES: BadgeMap = { myTasks: 0, reviewQueue: 0, approvalQueue: 0, anomalies: 0 }

function NavSection({
  group,
  items,
  collapsed,
  expanded,
  onToggle,
  badges,
  pathname,
  isFirst,
}: {
  group: NavGroup
  items: NavItem[]
  collapsed: boolean
  expanded: boolean
  onToggle: () => void
  badges: BadgeMap
  pathname: string
  isFirst: boolean
}) {
  const { t } = useTranslation()

  // Collapsed (icon rail): flat list of icons, groups separated by a hairline.
  if (collapsed) {
    return (
      <div className={isFirst ? '' : 'mt-2 border-t border-[var(--nav-divider)] pt-2'}>
        {items.map((it) => (
          <RailItem key={it.path} item={it} badges={badges} pathname={pathname} />
        ))}
      </div>
    )
  }

  const aggBadge = items.reduce((s, it) => (it.badgeKey ? s + badges[it.badgeKey] : s), 0)
  const hasActive = items.some((it) => isActivePath(pathname, it.path))

  return (
    <div className={isFirst ? '' : 'mt-4'}>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        className="group flex h-7 w-full items-center gap-1 rounded-[var(--radius-sm)] px-2 text-left text-caption font-medium text-[var(--nav-fg-muted)] transition-colors hover:text-[var(--nav-fg-strong)]"
      >
        <span className="truncate">{t(group.label)}</span>
        <ChevronDown
          aria-hidden
          className={`h-3 w-3 flex-shrink-0 opacity-0 transition-[transform,opacity] duration-200 ease-[var(--ease-out)] group-hover:opacity-100 group-focus-visible:opacity-100 ${expanded ? '' : '-rotate-90 opacity-100'}`}
        />
        <span className="flex-1" />
        {!expanded &&
          (aggBadge > 0 || hasActive) &&
          (aggBadge > 0 ? (
            <CountBadge value={aggBadge} />
          ) : (
            <span aria-hidden className="mr-1 h-1.5 w-1.5 rounded-full bg-[var(--color-signal)]" />
          ))}
      </button>

      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div key="items" {...collapseMotion}>
            <div className="space-y-px pt-0.5">
              {items.map((it) => (
                <NavRow key={it.path} item={it} badges={badges} pathname={pathname} />
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

/* ─── Items ──────────────────────────────────────────────────────────── */

function tourTagFor(path: string): string | undefined {
  if (path === '/' || path === '/my-tasks') return 'sidebar-home'
  if (path === '/reports/library') return 'sidebar-library'
  return undefined
}

function CountBadge({
  value,
  tone = 'neutral',
  active = false,
}: {
  value: number
  tone?: 'neutral' | 'warning'
  active?: boolean
}) {
  const style: CSSProperties =
    tone === 'warning'
      ? { background: 'var(--status-warning-soft)', color: 'var(--status-warning)' }
      : active
        ? { background: 'var(--btn-primary-bg)', color: 'var(--btn-primary-fg)' }
        : { background: 'var(--nav-badge-bg)', color: 'var(--nav-badge-fg)' }
  return (
    <span
      className="relative inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1.5 text-[11px] font-medium leading-none tabular-nums"
      style={style}
    >
      {value > 99 ? '99+' : value}
    </span>
  )
}

function NavRow({ item, badges, pathname }: { item: NavItem; badges: BadgeMap; pathname: string }) {
  const { t } = useTranslation()
  const Icon = item.icon
  const isActive = isActivePath(pathname, item.path)
  const badge = item.badgeKey ? badges[item.badgeKey] : 0

  return (
    <NavLink
      to={item.path}
      end={item.path === '/'}
      data-tour={tourTagFor(item.path)}
      className={`group relative flex h-11 items-center gap-2.5 rounded-[var(--radius-md)] px-2 text-small transition-colors duration-[120ms] lg:h-8
        ${isActive ? 'font-medium text-[var(--nav-fg-strong)]' : 'text-[var(--nav-fg)] hover:bg-[var(--nav-hover-bg)] hover:text-[var(--nav-fg-strong)]'}`}
    >
      {isActive && (
        // One sliding pill that glides between items.
        <motion.span
          layoutId="nav-active"
          transition={spring.snappy}
          aria-hidden
          className="absolute inset-0 rounded-[var(--radius-md)]"
          style={{ background: 'var(--nav-active-bg)', boxShadow: 'var(--nav-active-ring)' }}
        />
      )}
      <Icon
        strokeWidth={1.75}
        className={`relative h-4 w-4 flex-shrink-0 transition-colors ${isActive ? 'text-[var(--color-brand)]' : 'text-[var(--nav-icon)] group-hover:text-[var(--nav-fg-strong)]'}`}
      />
      <span className="relative flex-1 truncate">{t(item.label)}</span>
      {item.pin && !isActive && !badge && (
        <span
          className="relative h-1.5 w-1.5 flex-shrink-0 rounded-full bg-[var(--accent-lime)]"
          title={t('shell.sidebar.flagship')}
        />
      )}
      {badge > 0 && (
        <CountBadge
          value={badge}
          tone={item.badgeKey === 'anomalies' ? 'warning' : 'neutral'}
          active={isActive && item.badgeKey !== 'anomalies'}
        />
      )}
    </NavLink>
  )
}

function RailItem({ item, badges, pathname }: { item: NavItem; badges: BadgeMap; pathname: string }) {
  const { t } = useTranslation()
  const Icon = item.icon
  const isActive = isActivePath(pathname, item.path)
  const badge = item.badgeKey ? badges[item.badgeKey] : 0
  const label = t(item.label)

  return (
    <Tooltip content={label} side="right">
      <NavLink
        to={item.path}
        end={item.path === '/'}
        aria-label={label}
        data-tour={tourTagFor(item.path)}
        className={`group relative my-px flex h-9 w-full items-center justify-center rounded-[var(--radius-md)] transition-colors duration-[120ms]
          ${isActive ? 'text-[var(--color-brand)]' : 'text-[var(--nav-icon)] hover:bg-[var(--nav-hover-bg)] hover:text-[var(--nav-fg-strong)]'}`}
      >
        {isActive && (
          <motion.span
            layoutId="nav-active-rail"
            transition={spring.snappy}
            aria-hidden
            className="absolute inset-0 rounded-[var(--radius-md)]"
            style={{ background: 'var(--nav-active-bg)', boxShadow: 'var(--nav-active-ring)' }}
          />
        )}
        <Icon strokeWidth={1.75} className="relative h-[18px] w-[18px]" />
        {item.pin && !isActive && !badge && (
          <span
            className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-[var(--accent-lime)]"
            title={t('shell.sidebar.flagship')}
          />
        )}
        {badge > 0 && (
          <span
            className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 text-[10px] font-semibold leading-none tabular-nums ring-2 ring-[var(--bg-app)]"
            style={
              item.badgeKey === 'anomalies'
                ? { background: 'var(--status-warning)', color: '#fff' }
                : { background: 'var(--btn-primary-bg)', color: 'var(--btn-primary-fg)' }
            }
          >
            {badge > 99 ? '99+' : badge}
          </span>
        )}
      </NavLink>
    </Tooltip>
  )
}

/* ─── Live badges ────────────────────────────────────────────────────── */

function useBadges(): BadgeMap {
  const { user } = useAuth()
  const { active: framework } = useFramework()
  // Don't ask for what the server will refuse: the scan needs analytics.view,
  // the org-wide assignment list (the queue badges) needs workflow.view.
  const perms = resolvePermissions(user)
  const canScan = hasPermission(perms, 'analytics.view')
  const canSeeQueues = hasPermission(perms, 'workflow.view')
  // The shared caches My Day, My Tasks and the queues already read (and
  // invalidate after every change) — no polling of its own.
  const mine = useMyAssignments()
  const all = useAssignments(canSeeQueues && !!user)
  const scan = useAnomalyScan('role', { includeSuppressed: false, limit: 1, enabled: canScan && !!user })

  return useMemo(() => {
    const fw = (all.data ?? []).filter((a) => a.framework_id === framework.id)
    return {
      // Same definition as My Day / My Tasks (lib/journey): open = not started, in progress or sent back.
      myTasks: (mine.data ?? []).filter((a) => a.framework_id === framework.id && isOpenAssignment(a)).length,
      reviewQueue: fw.filter((a) => a.status === 'submitted').length,
      approvalQueue: fw.filter((a) => a.status === 'reviewed').length,
      anomalies: scan.data?.summary.critical ?? 0,
    }
  }, [all.data, mine.data, scan.data, framework.id])
}
