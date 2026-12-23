import {
  BarChart3,
  ClipboardList,
  FileText,
  Home,
  ListChecks,
  Route,
  Settings,
  Wand2,
  type LucideIcon,
} from 'lucide-react'
import { SECTION_QUEUE_PERMISSIONS, canAccessRoute, hasPermission, type Permission } from '../../../shared/access'

/**
 * Navigation — the one source for the sidebar, the hub tab bars, the command
 * palette's "Go to" list and the top-bar breadcrumb.
 *
 * Six destinations follow the reporting cycle (Home, Plan, Collect, Review,
 * Report, Insights); Settings sits behind the gear. A destination is a hub:
 * a tab bar above pages that keep their own URLs. Some tabs group a few
 * related pages (`children`), shown as a second row.
 *
 * What a session sees is decided by its permissions only: a link shows when
 * the route guard would open it (`canAccessRoute`) and its optional gate
 * holds. Gates only ever hide a link the session could open by URL; they
 * never grant anything. Role slugs are not consulted, so tenant-defined roles
 * get the navigation their permissions describe.
 *
 * Every path is a route in `app/routes.tsx` (src/test/unit/routes.test.tsx).
 * Labels are i18n keys.
 */
export type DestinationKey = 'home' | 'plan' | 'collect' | 'review' | 'report' | 'insights' | 'settings' | 'future'

/** Live counts a link can carry (see hubs/useNavBadges). */
export type NavBadgeKey = 'myTasks' | 'review' | 'approval' | 'sections' | 'signatures' | 'anomalies'

interface Gate {
  /** Every one of these permissions, on top of the route's own. */
  requires?: readonly Permission[]
  /** At least one of these permissions. */
  anyOf?: readonly Permission[]
}

export interface HubLink extends Gate {
  id: string
  path: string
  label: string
  /** Other URL prefixes that belong to this link (detail pages living elsewhere). */
  match?: readonly string[]
  badge?: NavBadgeKey
}

export interface HubTab extends Gate {
  id: string
  label: string
  /** A tab is either one page (`path`) or a group of pages (`children`). */
  path?: string
  match?: readonly string[]
  badge?: NavBadgeKey
  children?: readonly HubLink[]
  /** Shown only while that destination is hidden for the session (My tasks moves to Home for authors). */
  onlyWithout?: DestinationKey
}

export interface Destination extends Gate {
  key: DestinationKey
  label: string
  icon: LucideIcon
  tabs: readonly HubTab[]
}

const MY_TASKS = { path: '/my-tasks', match: ['/data/entry'], badge: 'myTasks' } as const

export const DESTINATIONS: readonly Destination[] = [
  {
    key: 'home',
    label: 'shell.nav.home',
    icon: Home,
    tabs: [
      { id: 'my-day', label: 'shell.nav.tabs.myDay', path: '/' },
      {
        id: 'tasks',
        label: 'shell.nav.tabs.myTasks',
        ...MY_TASKS,
        anyOf: ['data.enter', 'data.upload'],
        onlyWithout: 'collect',
      },
      { id: 'messages', label: 'shell.nav.tabs.messages', path: '/inbox' },
      { id: 'calendar', label: 'shell.nav.tabs.calendar', path: '/work/calendar', requires: ['mytasks.view'] },
    ],
  },
  {
    key: 'plan',
    label: 'shell.nav.plan',
    icon: Route,
    tabs: [
      { id: 'setup', label: 'shell.nav.tabs.setup', path: '/setup' },
      { id: 'cycles', label: 'shell.nav.tabs.cycles', path: '/admin/periods' },
      { id: 'materiality', label: 'shell.nav.tabs.materiality', path: '/admin/materiality' },
      { id: 'assignments', label: 'shell.nav.tabs.assignments', path: '/admin/assignments' },
      // Setting a target is an organisation decision; everyone else reads them under Insights.
      { id: 'targets', label: 'shell.nav.tabs.climateTargets', path: '/admin/targets', requires: ['admin.org'] },
    ],
  },
  {
    key: 'collect',
    label: 'shell.nav.collect',
    icon: ClipboardList,
    // People who put data in or hand it out; read-only roles reach figures through Report and Insights.
    anyOf: ['data.upload', 'calculators.edit', 'admin.assignments'],
    tabs: [
      { id: 'tasks', label: 'shell.nav.tabs.myTasks', ...MY_TASKS },
      { id: 'bulk', label: 'shell.nav.tabs.bulkEntry', path: '/data/spreadsheet' },
      { id: 'evidence', label: 'shell.nav.tabs.evidence', path: '/data/evidence' },
      { id: 'sources', label: 'shell.nav.tabs.dataSources', path: '/data/connectors' },
      {
        id: 'calculators',
        label: 'shell.nav.tabs.calculators',
        children: [
          { id: 'activity', label: 'shell.nav.tabs.calcActivity', path: '/calculators' },
          { id: 'scope3', label: 'shell.nav.tabs.calcScope3', path: '/calculators/scope3' },
          { id: 'pcaf', label: 'shell.nav.tabs.calcPcaf', path: '/calculators/pcaf' },
        ],
      },
      { id: 'ledger', label: 'shell.nav.tabs.greenLedger', path: '/data/green-ledger' },
      // The scan behind this page is an analytics API.
      {
        id: 'checks',
        label: 'shell.nav.tabs.checks',
        path: '/data/anomalies',
        requires: ['analytics.view'],
        badge: 'anomalies',
      },
    ],
  },
  {
    key: 'review',
    label: 'shell.nav.review',
    icon: ListChecks,
    // People with something waiting in a queue: to review, approve or sign, or a report section to
    // write or review (authors reach their sections here in one click).
    anyOf: ['workflow.review', 'workflow.approve', 'reports.signoff', ...SECTION_QUEUE_PERMISSIONS],
    tabs: [
      {
        id: 'queue',
        label: 'shell.nav.tabs.queue',
        children: [
          { id: 'review', label: 'shell.nav.tabs.toReview', path: '/workflow/review', badge: 'review' },
          { id: 'approval', label: 'shell.nav.tabs.toApprove', path: '/workflow/approval', badge: 'approval' },
          { id: 'sections', label: 'shell.nav.tabs.reportSections', path: '/workflow/sections', badge: 'sections' },
          { id: 'signatures', label: 'shell.nav.tabs.signatures', path: '/workflow/signatures', badge: 'signatures' },
        ],
      },
      { id: 'progress', label: 'shell.nav.tabs.progress', path: '/workflow' },
      { id: 'rollup', label: 'shell.nav.tabs.groupRollup', path: '/aggregator' },
    ],
  },
  {
    key: 'report',
    label: 'shell.nav.report',
    icon: FileText,
    tabs: [
      { id: 'reports', label: 'shell.nav.tabs.reports', path: '/reports' },
      {
        id: 'index',
        label: 'shell.nav.tabs.disclosureIndex',
        path: '/reports/library',
        match: ['/disclosure-editor'],
      },
      // The drafting API (api/ai/draft.ts) takes reports.view (the route's own rule) plus either of these.
      {
        id: 'ai',
        label: 'shell.nav.tabs.aiDrafting',
        path: '/reports/ai',
        anyOf: ['reports.create', 'reports.author'],
      },
      {
        id: 'outputs',
        label: 'shell.nav.tabs.outputs',
        path: '/reports/ixbrl',
        anyOf: ['reports.create', 'reports.publish', 'reports.signoff', 'audit.view'],
      },
      { id: 'assurance', label: 'shell.nav.tabs.assurance', path: '/reports/auditor' },
    ],
  },
  {
    key: 'insights',
    label: 'shell.nav.insights',
    icon: BarChart3,
    requires: ['analytics.view'],
    tabs: [
      { id: 'analytics', label: 'shell.nav.tabs.analytics', path: '/analytics' },
      { id: 'anomalies', label: 'shell.nav.tabs.anomalies', path: '/data/anomalies', badge: 'anomalies' },
      { id: 'rollup', label: 'shell.nav.tabs.rollup', path: '/aggregator' },
      { id: 'targets', label: 'shell.nav.tabs.targets', path: '/admin/targets' },
    ],
  },
]

const REFERENCE_EDITORS: readonly Permission[] = ['admin.settings', 'admin.assignments']

/** Settings, behind the gear. */
export const SETTINGS: Destination = {
  key: 'settings',
  label: 'shell.nav.settings',
  icon: Settings,
  tabs: [
    { id: 'organisation', label: 'shell.nav.tabs.organisation', path: '/settings' },
    {
      id: 'people',
      label: 'shell.nav.tabs.people',
      children: [
        { id: 'users', label: 'shell.nav.tabs.users', path: '/admin/users' },
        { id: 'scim', label: 'shell.nav.tabs.scim', path: '/admin/scim' },
      ],
    },
    {
      id: 'reference',
      label: 'shell.nav.tabs.referenceData',
      children: [
        { id: 'ef', label: 'shell.nav.tabs.emissionFactors', path: '/data/ef-library', anyOf: REFERENCE_EDITORS },
        { id: 'gwp', label: 'shell.nav.tabs.gwp', path: '/admin/gwp' },
        {
          id: 'standard',
          label: 'shell.nav.tabs.dataStandard',
          path: '/admin/data-standard',
          anyOf: REFERENCE_EDITORS,
        },
      ],
    },
    {
      id: 'developer',
      label: 'shell.nav.tabs.developer',
      children: [
        { id: 'api-keys', label: 'shell.nav.tabs.apiKeys', path: '/admin/api-keys' },
        { id: 'status', label: 'shell.nav.tabs.systemStatus', path: '/admin/system-status' },
      ],
    },
    {
      id: 'trust',
      label: 'shell.nav.tabs.trust',
      children: [
        { id: 'audit', label: 'shell.nav.tabs.activityHistory', path: '/admin/audit' },
        { id: 'chain', label: 'shell.nav.tabs.auditChain', path: '/admin/audit-chain' },
      ],
    },
    // Any member may open the page (trial banner, e-mails); the menu lists it for those who can act on it.
    {
      id: 'access',
      label: 'shell.nav.tabs.workspaceAccess',
      path: '/settings/workspace-access',
      anyOf: ['admin.org', 'admin.users', 'reports.publish'],
    },
  ],
}

/**
 * Future Reporting (beta): a guided preview of AI-led reporting. It is not a
 * stage of the cycle, so it sits apart from the six destinations, marked as
 * beta in the sidebar and listed in the palette. Open to every member of the organisation.
 */
export const FUTURE: Destination = {
  key: 'future',
  label: 'shell.nav.future',
  icon: Wand2,
  tabs: [{ id: 'preview', label: 'shell.nav.tabs.futurePreview', path: '/future' }],
}

const ALL: readonly Destination[] = [...DESTINATIONS, SETTINGS, FUTURE]

/** Every path the navigation links to (route-table gate). */
export const NAV_PATHS: readonly string[] = [
  ...new Set(ALL.flatMap((d) => d.tabs.flatMap((t) => (t.children ? t.children.map((c) => c.path) : [t.path ?? ''])))),
].filter(Boolean)

type Perms = readonly string[]

function passes(perms: Perms, gate: Gate): boolean {
  if (gate.requires && !gate.requires.every((p) => hasPermission(perms, p))) return false
  if (gate.anyOf && !gate.anyOf.some((p) => hasPermission(perms, p))) return false
  return true
}

const opens = (perms: Perms, l: Gate & { path: string }) => canAccessRoute(perms, l.path) && passes(perms, l)

export interface ResolvedLink {
  id: string
  path: string
  label: string
  match: readonly string[]
  badge?: NavBadgeKey
}

export interface ResolvedTab extends ResolvedLink {
  /** The group's visible pages (empty for a single-page tab). */
  links: ResolvedLink[]
}

export interface ResolvedDestination {
  key: DestinationKey
  label: string
  icon: LucideIcon
  /** Where the sidebar link goes: the first tab the session can open. */
  path: string
  tabs: ResolvedTab[]
}

const toLink = (l: HubLink): ResolvedLink => ({
  id: l.id,
  path: l.path,
  label: l.label,
  match: l.match ?? [],
  badge: l.badge,
})

function resolveTabs(dest: Destination, perms: Perms, hidden: ReadonlySet<DestinationKey>): ResolvedTab[] {
  const tabs: ResolvedTab[] = []
  for (const tab of dest.tabs) {
    if (!passes(perms, tab)) continue
    if (tab.onlyWithout && !hidden.has(tab.onlyWithout)) continue
    if (tab.children) {
      const links = tab.children.filter((c) => opens(perms, c)).map(toLink)
      if (links.length === 0) continue
      tabs.push({ id: tab.id, label: tab.label, path: links[0].path, match: [], links })
    } else if (tab.path && canAccessRoute(perms, tab.path)) {
      tabs.push({
        id: tab.id,
        label: tab.label,
        path: tab.path,
        match: tab.match ?? [],
        badge: tab.badge,
        links: [],
      })
    }
  }
  return tabs
}

/** Destinations whose own gate fails for these permissions. */
function hiddenDestinations(perms: Perms): Set<DestinationKey> {
  return new Set(ALL.filter((d) => !passes(perms, d)).map((d) => d.key))
}

function resolve(dest: Destination, perms: Perms, hidden: ReadonlySet<DestinationKey>): ResolvedDestination | null {
  if (hidden.has(dest.key)) return null
  const tabs = resolveTabs(dest, perms, hidden)
  if (tabs.length === 0) return null
  return { key: dest.key, label: dest.label, icon: dest.icon, path: tabs[0].path, tabs }
}

/** The sidebar for a session: the destinations it can open, in cycle order. */
export function visibleDestinations(perms: Perms): ResolvedDestination[] {
  const hidden = hiddenDestinations(perms)
  return DESTINATIONS.flatMap((d) => resolve(d, perms, hidden) ?? [])
}

/** Settings for a session, or null when nothing behind the gear is open to it. */
export function visibleSettings(perms: Perms): ResolvedDestination | null {
  return resolve(SETTINGS, perms, hiddenDestinations(perms))
}

/** Future Reporting for a session, or null when it is not a member of an organisation. */
export function visibleFuture(perms: Perms): ResolvedDestination | null {
  return resolve(FUTURE, perms, hiddenDestinations(perms))
}

/** Length of the prefix of a link that owns `pathname` (0 = no match). `/` matches only itself. */
function matchLength(pathname: string, l: { path: string; match: readonly string[] }): number {
  let best = 0
  for (const prefix of [l.path, ...l.match]) {
    const hit = prefix === '/' ? pathname === '/' : pathname === prefix || pathname.startsWith(prefix + '/')
    if (hit && prefix.length > best) best = prefix.length
  }
  return best
}

export interface HubMatch {
  destination: ResolvedDestination
  tab: ResolvedTab
  /** The page inside a grouped tab. */
  link: ResolvedLink | null
}

type Scored = HubMatch & { length: number }

function matchIn(destination: ResolvedDestination, pathname: string): Scored | null {
  let best: Scored | null = null
  for (const tab of destination.tabs) {
    const candidates: Array<{ target: ResolvedLink; link: ResolvedLink | null }> = tab.links.length
      ? tab.links.map((l) => ({ target: l, link: l }))
      : [{ target: tab, link: null }]
    for (const c of candidates) {
      const length = matchLength(pathname, c.target)
      if (length > (best?.length ?? 0)) best = { destination, tab, link: c.link, length }
    }
  }
  return best
}

function bestMatch(
  destinations: readonly ResolvedDestination[],
  pathname: string,
  preferred?: DestinationKey | null,
): HubMatch | null {
  let best: Scored | null = null
  for (const d of destinations) {
    const m = matchIn(d, pathname)
    if (!m) continue
    if (!best || m.length > best.length || (m.length === best.length && d.key === preferred)) best = m
  }
  return best ? { destination: best.destination, tab: best.tab, link: best.link } : null
}

/**
 * The hub a URL belongs to for this session. A few pages sit in two hubs
 * (anomalies, roll-up, targets): `preferred` — the hub the user is already
 * in — wins when it also holds the page; otherwise cycle order decides.
 */
export function resolveHub(pathname: string, perms: Perms, preferred?: DestinationKey | null): HubMatch | null {
  const extra = [visibleSettings(perms), visibleFuture(perms)].filter((d): d is ResolvedDestination => d !== null)
  return bestMatch([...visibleDestinations(perms), ...extra], pathname, preferred)
}

/** Pages that take the whole work surface (editors, readers): the hub tab bar steps aside. */
const FOCUS_ROUTES: readonly RegExp[] = [
  /^\/reports\/(?!(?:library|ixbrl|auditor|ai)$)[^/]+(?:\/read)?$/,
  /^\/disclosure-editor\//,
  /^\/data\/entry\//,
]

export function isFocusRoute(pathname: string): boolean {
  return FOCUS_ROUTES.some((rx) => rx.test(pathname))
}

/** Everything granted, to name a URL regardless of the session. */
const UNGATED: ResolvedDestination[] = ALL.map((d) => ({
  key: d.key,
  label: d.label,
  icon: d.icon,
  path: '',
  tabs: d.tabs
    .filter((t) => !t.onlyWithout)
    .map((t) => ({
      id: t.id,
      label: t.label,
      path: t.path ?? t.children?.[0]?.path ?? '',
      match: t.match ?? [],
      badge: t.badge,
      links: (t.children ?? []).map(toLink),
    })),
}))

/**
 * Breadcrumb for a URL: destination, then the page. Independent of
 * permissions (the route guard decides whether the page renders).
 */
export function routeTitleFor(
  pathname: string,
  preferred?: DestinationKey | null,
): { title: string; section: string } | undefined {
  const m = bestMatch(UNGATED, pathname, preferred)
  return m ? { section: m.destination.label, title: (m.link ?? m.tab).label } : undefined
}
