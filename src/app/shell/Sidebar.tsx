import { Link } from 'react-router-dom'
import { type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, ChevronsUpDown, PanelLeftClose, PanelLeftOpen, type LucideIcon } from 'lucide-react'
import { useAuth } from '../../lib/session'
import { resolveRole, ROLE_CATALOG } from '../../lib/rbac'
import { roleDisplayName } from '../../lib/roles'
import { systemRole } from '../../../shared/access'
import { FRAMEWORKS, frameworkName, useFramework } from '../../lib/frameworks'
import { useOrgBrand } from '../../lib/queries'
import { useHome } from '../../lib/queries'
import { visibleDestinations, visibleSettings, type ResolvedDestination } from './navigation'
import { useCurrentHub, type HubLinkState } from './shellContext'
import { destinationBadge, useNavBadges } from '../hubs/useNavBadges'
import SetupGuide from './SetupGuide'
import AccountMenu from './AccountMenu'
import Avatar from '../../ui/Avatar'
import Tooltip from '../../ui/Tooltip'
import Menu from '../../ui/Menu'

interface SidebarProps {
  collapsed: boolean
  onToggle: () => void
}

/**
 * The SetupChecklistCard (features/onboarding) paints with the on-ink
 * `--sidebar-*` tokens. The sidebar sits on the light canvas, so map those
 * tokens to the canvas navigation palette inside this subtree.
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

/** Anchors the product tour points at (app/shell/ProductTour.tsx). */
const TOUR: Partial<Record<ResolvedDestination['key'], string>> = { home: 'sidebar-home', report: 'sidebar-library' }

/**
 * Sidebar — sits directly on the canvas. Top to bottom: the organisation and
 * its open reporting period, the destinations this session can open (six at
 * most, in the order of the reporting cycle), the setup guide for setup
 * owners, Settings behind the gear, the signed-in user, one quiet credit
 * line. What shows is decided by permissions (navigation.ts), never by role
 * name.
 */
export default function Sidebar({ collapsed, onToggle }: SidebarProps) {
  const { t, i18n } = useTranslation()
  const { user, permissions } = useAuth()
  const hub = useCurrentHub()
  const brand = useOrgBrand()
  const badges = useNavBadges()
  const destinations = visibleDestinations(permissions)
  const settings = visibleSettings(permissions)
  const activeKey = hub?.destination.key ?? null

  // The footer names the user's own role; a tenant-defined role falls back to the nearest built-in name.
  const primary = (user as { primaryRole?: string | null } | null)?.primaryRole ?? null
  const own = primary ? systemRole(primary) : null
  const fallback = resolveRole(user)
  const roleName = own
    ? roleDisplayName({ slug: own.slug, name: own.name }, i18n.language.startsWith('zh'))
    : t(`shell.roles.${fallback}.name`, { defaultValue: ROLE_CATALOG[fallback].name })
  const userName = user?.name ?? user?.email ?? ''

  return (
    <aside
      style={NAV_SCOPE}
      className={`${collapsed ? 'w-[var(--sidebar-w-collapsed)]' : 'w-[var(--sidebar-w)]'} relative flex h-full flex-shrink-0 flex-col
        bg-[var(--bg-app)] text-[var(--nav-fg)] transition-[width] duration-[240ms] ease-[var(--ease-out)]`}
    >
      {/* Organisation + collapse */}
      <div
        className={`flex h-[52px] flex-shrink-0 items-center ${collapsed ? 'justify-center px-0' : 'gap-2 pl-4 pr-2'}`}
      >
        {collapsed ? (
          <Tooltip content={brand.name} side="right">
            <span className="inline-flex">
              <Avatar name={brand.name} shape="square" size="md" />
            </span>
          </Tooltip>
        ) : (
          <>
            <Avatar name={brand.name} shape="square" size="sm" />
            <p
              className="min-w-0 flex-1 truncate text-small font-semibold leading-tight text-[var(--nav-fg-strong)]"
              title={brand.name}
            >
              {brand.name}
            </p>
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

      {!collapsed && (
        <div className="flex-shrink-0 px-2.5 pb-2">
          <PeriodSwitcher />
        </div>
      )}

      {/* Destinations */}
      <nav
        aria-label={t('shell.navMenu')}
        className={`nx-scroll-quiet flex-1 space-y-px overflow-y-auto overflow-x-hidden ${collapsed ? 'px-2' : 'px-2.5'} pb-3 pt-1`}
      >
        {destinations.map((d) => (
          <NavItem
            key={d.key}
            to={d.path}
            state={{ hub: d.key }}
            icon={d.icon}
            label={t(d.label)}
            active={d.key === activeKey}
            badge={destinationBadge(d, badges)}
            collapsed={collapsed}
            tour={TOUR[d.key]}
            dataNav={d.key}
          />
        ))}
      </nav>

      {/* Setup guide (setup owners only) */}
      <div className="flex-shrink-0 [&>*]:mx-2.5 [&>*]:mb-2">
        <SetupGuide collapsed={collapsed} />
      </div>

      {/* Settings, user, credit */}
      <div
        className={`flex-shrink-0 space-y-px border-t border-[var(--nav-divider)] ${collapsed ? 'px-2 py-2' : 'px-2.5 pb-3 pt-2'}`}
      >
        {settings && (
          <NavItem
            to={settings.path}
            state={{ hub: 'settings' }}
            icon={settings.icon}
            label={t(settings.label)}
            active={activeKey === 'settings'}
            badge={0}
            collapsed={collapsed}
            dataNav="settings"
          />
        )}
        <AccountMenu
          side="top"
          align="start"
          className="w-full"
          trigger={(props) => (
            <button
              type="button"
              {...props}
              title={collapsed ? userName : undefined}
              aria-label={collapsed ? t('shell.sidebar.accountMenu') : undefined}
              className={`group flex w-full items-center rounded-[var(--radius-md)] text-left transition-colors hover:bg-[var(--nav-hover-bg)] aria-expanded:bg-[var(--nav-hover-bg)]
                ${collapsed ? 'h-10 justify-center' : 'h-11 gap-2.5 px-2'}`}
            >
              <Avatar name={userName} size={collapsed ? 'md' : 'sm'} />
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
        {collapsed ? (
          <Tooltip content={t('shell.sidebar.expand')} side="right">
            <button
              type="button"
              onClick={onToggle}
              aria-label={t('shell.sidebar.expand')}
              className="pressable mx-auto flex h-8 w-8 items-center justify-center rounded-[var(--radius-md)] text-[var(--nav-icon)] transition-colors hover:bg-[var(--nav-hover-bg)] hover:text-[var(--nav-fg-strong)]"
            >
              <PanelLeftOpen className="h-4 w-4" strokeWidth={1.75} />
            </button>
          </Tooltip>
        ) : (
          <p className="px-2 pt-2 text-caption leading-4 text-[var(--nav-fg-muted)]" data-cobrand>
            {t('shell.sidebar.cobrand')}
          </p>
        )}
      </div>
    </aside>
  )
}

/* ─── One navigation row (or rail icon when collapsed) ────────────────── */

function NavItem({
  to,
  state,
  icon: Icon,
  label,
  active,
  badge,
  collapsed,
  tour,
  dataNav,
}: {
  to: string
  state: HubLinkState
  icon: LucideIcon
  label: string
  active: boolean
  badge: number
  collapsed: boolean
  tour?: string
  dataNav: string
}) {
  const tone = active
    ? 'bg-[var(--nav-active-bg)] font-medium text-[var(--nav-fg-strong)]'
    : 'text-[var(--nav-fg)] hover:bg-[var(--nav-hover-bg)] hover:text-[var(--nav-fg-strong)]'
  const iconTone = active
    ? 'text-[var(--nav-fg-strong)]'
    : 'text-[var(--nav-icon)] group-hover:text-[var(--nav-fg-strong)]'
  const count = badge > 99 ? '99+' : badge

  if (collapsed) {
    return (
      <Tooltip content={label} side="right">
        <Link
          to={to}
          state={state}
          aria-label={label}
          aria-current={active ? 'page' : undefined}
          data-tour={tour}
          data-nav={dataNav}
          className={`group relative flex h-9 w-full items-center justify-center rounded-[var(--radius-md)] transition-colors duration-[120ms] ${tone}`}
        >
          <Icon strokeWidth={1.75} className={`h-[18px] w-[18px] ${iconTone}`} />
          {badge > 0 && (
            <span
              className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 text-[10px] font-medium leading-none tabular-nums ring-2 ring-[var(--bg-app)]"
              style={{ background: 'var(--btn-primary-bg)', color: 'var(--btn-primary-fg)' }}
            >
              {count}
            </span>
          )}
        </Link>
      </Tooltip>
    )
  }

  return (
    <Link
      to={to}
      state={state}
      aria-current={active ? 'page' : undefined}
      data-tour={tour}
      data-nav={dataNav}
      className={`group flex h-11 items-center gap-2.5 rounded-[var(--radius-md)] px-2 text-small transition-colors duration-[120ms] lg:h-8 ${tone}`}
    >
      <Icon strokeWidth={1.75} className={`h-4 w-4 flex-shrink-0 transition-colors ${iconTone}`} />
      <span className="flex-1 truncate">{label}</span>
      {badge > 0 && (
        <span
          className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1.5 text-[11px] font-medium leading-none tabular-nums"
          style={{ background: 'var(--nav-badge-bg)', color: 'var(--nav-badge-fg)' }}
          data-nav-count
        >
          {count}
        </span>
      )}
    </Link>
  )
}

/* ─── Reporting period + framework ────────────────────────────────────── */

/**
 * The period the organisation is reporting on (from the home payload — the
 * server's open period for this session) and the disclosure framework the
 * pages are scoped to, which the user can switch between enabled frameworks.
 */
function PeriodSwitcher() {
  const { t, i18n } = useTranslation()
  const { active, setActive, enabled } = useFramework()
  const { data } = useHome()
  const period = data?.period ?? null
  const choices = FRAMEWORKS.filter((f) => f.status === 'active' && enabled.includes(f.id))
  const periodLabel = period?.label ?? t('shell.sidebar.noPeriod')

  return (
    <Menu
      align="start"
      width={248}
      className="w-full"
      aria-label={t('shell.sidebar.periodSwitcher')}
      header={
        <div className="min-w-0">
          <p className="text-caption text-[var(--text-tertiary)]">{t('shell.sidebar.period')}</p>
          <p className="mt-0.5 truncate text-small font-medium text-[var(--text-primary)]">{periodLabel}</p>
        </div>
      }
      items={[
        { id: 'framework-heading', heading: t('shell.sidebar.framework') },
        ...choices.map((f) => ({
          id: f.id,
          label: f.code,
          hint: frameworkName(f, i18n.language).replace(f.code + ': ', ''),
          trailing:
            f.id === active.id ? <Check aria-hidden className="h-3.5 w-3.5 text-[var(--text-primary)]" /> : undefined,
          onSelect: () => setActive(f.id),
        })),
      ]}
      trigger={(props) => (
        <button
          type="button"
          {...props}
          aria-label={t('shell.sidebar.periodSwitcher')}
          data-period-switcher
          className="group flex h-8 w-full items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--nav-divider)] px-2 text-left text-caption text-[var(--nav-fg)] transition-colors hover:bg-[var(--nav-hover-bg)] aria-expanded:bg-[var(--nav-hover-bg)]"
        >
          <span className="min-w-0 flex-1 truncate">
            <span className="font-medium text-[var(--nav-fg-strong)]">{periodLabel}</span>
            <span className="text-[var(--nav-fg-muted)]"> · {active.code}</span>
          </span>
          <ChevronsUpDown aria-hidden className="h-3.5 w-3.5 flex-shrink-0 text-[var(--nav-fg-muted)]" />
        </button>
      )}
    />
  )
}
