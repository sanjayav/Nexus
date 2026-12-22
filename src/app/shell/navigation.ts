import {
  Briefcase,
  FileBarChart,
  Database,
  BarChart3,
  LayoutDashboard,
  Inbox,
  ClipboardList,
  FileText,
  Library,
  UserCog,
  Plug,
  BookOpen,
  Calculator,
  AlertTriangle,
  Paperclip,
  Sparkles,
  Users,
  Scale,
  Target,
  Settings,
  ShieldCheck,
  Activity,
  KeyRound,
  Leaf,
  CalendarRange,
  Hash,
  Hourglass,
} from 'lucide-react'
import type { PlatformRole } from '../../lib/rbac'

/**
 * Navigation — the single source for the sidebar groups, the admin tray and
 * the top-bar page titles. Every path here is a canonical route in
 * `app/routes.tsx` (enforced by `src/test/unit/routes.test.ts`). Labels are
 * i18n keys rendered with t().
 */
export type NavItem = {
  path: string
  label: string
  icon: typeof LayoutDashboard
  roles?: PlatformRole[]
  badgeKey?: 'myTasks' | 'reviewQueue' | 'approvalQueue' | 'anomalies'
  /** Small amber dot for flagship features. */
  pin?: boolean
}

export type NavGroup = {
  key: string
  label: string
  icon: typeof Briefcase
  items: NavItem[]
  roles?: PlatformRole[]
}

const LEADS: PlatformRole[] = ['platform_admin', 'group_sustainability_officer', 'subsidiary_lead']
const REPORT_READERS: PlatformRole[] = [...LEADS, 'narrative_owner', 'auditor']
/** Roles that hold mytasks.view (the external auditor has no assigned tasks). */
const TASK_HOLDERS: PlatformRole[] = [...LEADS, 'plant_manager', 'data_contributor', 'narrative_owner']

export const NAV: NavGroup[] = [
  {
    key: 'work',
    label: 'shell.nav.groups.work',
    icon: Briefcase,
    items: [
      { path: '/', label: 'shell.nav.items.myDay', icon: LayoutDashboard },
      {
        path: '/my-tasks',
        label: 'shell.nav.items.tasks',
        icon: ClipboardList,
        badgeKey: 'myTasks',
        roles: TASK_HOLDERS,
      },
      { path: '/inbox', label: 'shell.nav.items.inbox', icon: Inbox },
    ],
  },
  {
    key: 'reports',
    label: 'shell.nav.groups.reports',
    icon: FileBarChart,
    items: [
      { path: '/reports', label: 'shell.nav.items.activeReports', icon: FileText, roles: REPORT_READERS },
      { path: '/reports/library', label: 'shell.nav.items.disclosuresLibrary', icon: Library, roles: REPORT_READERS },
    ],
  },
  {
    key: 'data',
    label: 'shell.nav.groups.data',
    icon: Database,
    roles: [...LEADS, 'plant_manager', 'data_contributor'],
    items: [
      { path: '/admin/assignments', label: 'shell.nav.items.assignments', icon: UserCog, roles: LEADS },
      { path: '/data/spreadsheet', label: 'shell.nav.items.spreadsheet', icon: ClipboardList },
      { path: '/data/evidence', label: 'shell.nav.items.evidence', icon: Paperclip },
      { path: '/calculators', label: 'shell.nav.items.calculators', icon: Calculator },
      { path: '/calculators/pcaf', label: 'shell.nav.items.pcafPortfolio', icon: Scale, pin: true, roles: LEADS },
      {
        path: '/data/green-ledger',
        label: 'shell.nav.items.greenLedger',
        icon: Leaf,
        roles: [...LEADS, 'plant_manager'],
      },
      { path: '/data/connectors', label: 'shell.nav.items.connectors', icon: Plug },
      { path: '/data/ef-library', label: 'shell.nav.items.emissionFactors', icon: BookOpen, roles: LEADS },
      { path: '/data/anomalies', label: 'shell.nav.items.anomalies', icon: AlertTriangle, badgeKey: 'anomalies' },
    ],
  },
  {
    key: 'analytics',
    label: 'shell.nav.groups.analytics',
    icon: BarChart3,
    roles: [...LEADS, 'plant_manager', 'auditor'],
    items: [
      { path: '/analytics', label: 'shell.nav.items.analytics', icon: BarChart3 },
      {
        path: '/reports/ai',
        label: 'shell.nav.items.aiReport',
        icon: Sparkles,
        pin: true,
        roles: [...LEADS, 'narrative_owner'],
      },
    ],
  },
]

export const ADMIN_TRAY: NavItem[] = [
  { path: '/admin/users', label: 'shell.nav.items.usersRoles', icon: Users, roles: ['platform_admin'] },
  {
    path: '/admin/periods',
    label: 'shell.nav.items.reportingCycles',
    icon: CalendarRange,
    roles: ['platform_admin', 'group_sustainability_officer'],
  },
  { path: '/admin/materiality', label: 'shell.nav.items.materiality', icon: Scale, roles: LEADS },
  {
    path: '/admin/targets',
    label: 'shell.nav.items.climateTargets',
    icon: Target,
    roles: ['platform_admin', 'group_sustainability_officer'],
  },
  {
    path: '/admin/data-standard',
    label: 'shell.nav.items.dataStandard',
    icon: BookOpen,
    roles: ['platform_admin', 'group_sustainability_officer'],
  },
  {
    path: '/admin/audit',
    label: 'shell.nav.items.activityHistory',
    icon: ShieldCheck,
    roles: ['platform_admin', 'auditor'],
  },
  { path: '/admin/audit-chain', label: 'shell.nav.items.auditChain', icon: Hash, roles: ['platform_admin', 'auditor'] },
  { path: '/admin/api-keys', label: 'shell.nav.items.apiKeys', icon: KeyRound, roles: ['platform_admin'] },
  { path: '/admin/scim', label: 'shell.nav.items.scim', icon: KeyRound, roles: ['platform_admin'] },
  { path: '/admin/system-status', label: 'shell.nav.items.systemStatus', icon: Activity, roles: ['platform_admin'] },
  { path: '/settings', label: 'shell.nav.items.settings', icon: Settings, roles: ['platform_admin'] },
  // Free trial status + "Request full platform" (any member may open it; administrators send the request).
  {
    path: '/settings/workspace-access',
    label: 'subscription.nav.label',
    icon: Hourglass,
    roles: ['platform_admin', 'group_sustainability_officer'],
  },
]

export function canSee(role: PlatformRole, required?: PlatformRole[]): boolean {
  return !required || required.length === 0 || required.includes(role)
}

/** Top-bar title + section for routes that are not (or not only) sidebar items. */
const EXTRA_TITLES: Record<string, { title: string; section?: string }> = {
  '/work/calendar': { title: 'shell.routes.calendar', section: 'shell.nav.groups.work' },
  '/workflow': { title: 'shell.routes.workflow' },
  '/workflow/review': { title: 'shell.routes.reviewQueue', section: 'shell.nav.groups.work' },
  '/workflow/approval': { title: 'shell.routes.approvalQueue', section: 'shell.nav.groups.work' },
  '/reports/ixbrl': { title: 'shell.routes.ixbrlPreview', section: 'shell.nav.groups.reports' },
  '/reports/auditor': { title: 'shell.routes.assuranceReview', section: 'shell.nav.groups.reports' },
  '/aggregator': { title: 'shell.routes.groupRollup', section: 'shell.nav.groups.reports' },
  '/setup': { title: 'shell.routes.setup', section: 'shell.nav.groups.admin' },
  '/admin/gwp': { title: 'shell.routes.gwpValues', section: 'shell.nav.groups.admin' },
}

export const ROUTE_TITLES: Record<string, { title: string; section?: string }> = {
  ...Object.fromEntries(NAV.flatMap((g) => g.items.map((it) => [it.path, { title: it.label, section: g.label }]))),
  ...Object.fromEntries(ADMIN_TRAY.map((it) => [it.path, { title: it.label, section: 'shell.nav.groups.admin' }])),
  ...EXTRA_TITLES,
}

/** Exact title, else the longest matching parent (so /data/connectors/:id keeps its parent's name). */
export function routeTitleFor(pathname: string): { title: string; section?: string } | undefined {
  if (pathname in ROUTE_TITLES) return ROUTE_TITLES[pathname]
  let best: string | null = null
  for (const key of Object.keys(ROUTE_TITLES)) {
    if (key !== '/' && pathname.startsWith(key + '/') && (!best || key.length > best.length)) best = key
  }
  return best ? ROUTE_TITLES[best] : undefined
}
