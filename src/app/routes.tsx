import { lazy, type ComponentType } from 'react'

/**
 * Route table — the single list of URLs the SPA serves.
 *
 * - `PAGES`: one lazy loader per page module (Vite emits a chunk per page).
 * - `APP_ROUTES`: authenticated pages rendered inside the app shell. Each URL
 *   is canonical: there is exactly one path per page.
 * - `PUBLIC_ROUTES`: token-gated pages rendered without the shell.
 * - `REDIRECTS`: old or alias URLs → their canonical replacement, so
 *   bookmarks and external links keep working.
 *
 * Navigation (shell/navigation.ts) groups these URLs into six destinations
 * and Settings; it never moves one. `src/test/unit/routes.test.tsx` checks
 * that every navigation link is a route, that redirects never chain, and that
 * every page module imports cleanly.
 */
export const PAGES = {
  // auth (Login, ForgotPassword, ResetPassword are eager — see App.tsx)
  // home + work
  MyTasks: () => import('../features/tasks/MyTasks'),
  WorkCalendar: () => import('../features/tasks/WorkCalendar'),
  Notifications: () => import('../features/notifications/Notifications'),
  // workflow
  Workflow: () => import('../features/workflow/Workflow'),
  WorkflowQueue: () => import('../features/workflow/WorkflowQueue'),
  AssignmentManager: () => import('../features/workflow/AssignmentManager'),
  ReportingPeriods: () => import('../features/workflow/ReportingPeriods'),
  // data
  DataEntry: () => import('../features/data-entry/DataEntry'),
  DataEntrySpreadsheet: () => import('../features/data-entry/DataEntrySpreadsheet'),
  EvidenceLibrary: () => import('../features/data-entry/EvidenceLibrary'),
  Connectors: () => import('../features/connectors/Connectors'),
  ConnectorDetail: () => import('../features/connectors/ConnectorDetail'),
  GreenLedger: () => import('../features/green-ledger/GreenLedger'),
  Calculators: () => import('../features/calculators/Calculators'),
  Scope3Calculators: () => import('../features/calculators/Scope3Calculators'),
  PcafPortfolio: () => import('../features/calculators/PcafPortfolio'),
  EFLibrary: () => import('../features/reference-data/EFLibrary'),
  GWPValues: () => import('../features/reference-data/GWPValues'),
  DataStandard: () => import('../features/reference-data/DataStandard'),
  // disclosure + reports
  ContentIndex: () => import('../features/disclosure/ContentIndex'),
  DisclosureEditor: () => import('../features/disclosure/DisclosureEditor'),
  ReportsHome: () => import('../features/reports/ReportsHome'),
  ReportBuilder: () => import('../features/reports/ReportBuilder'),
  ReportReader: () => import('../features/reports/ReportReader'),
  IXBRLPreview: () => import('../features/reports/IXBRLPreview'),
  AIReport: () => import('../features/reports/AIReport'),
  PublicReport: () => import('../features/reports/PublicReport'),
  VerifyReport: () => import('../features/reports/VerifyReport'),
  // assurance
  AuditorView: () => import('../features/assurance/AuditorView'),
  AuditorUpload: () => import('../features/assurance/AuditorUpload'),
  AuditLog: () => import('../features/assurance/AuditLog'),
  AuditChain: () => import('../features/assurance/AuditChain'),
  // analytics
  Analytics: () => import('../features/analytics/overview/AnalyticsPage'),
  AnomalyDetection: () => import('../features/analytics/anomalies/AnomaliesPage'),
  GroupRollup: () => import('../features/analytics/rollup/RollupPage'),
  ClimateTargets: () => import('../features/analytics/targets/TargetsPage'),
  Materiality: () => import('../features/analytics/materiality/MaterialityPage'),
  // admin
  UsersRoles: () => import('../features/admin/users/UsersRolesPage'),
  ScimTokens: () => import('../features/admin/ScimTokens'),
  ApiKeys: () => import('../features/admin/ApiKeys'),
  SystemStatus: () => import('../features/admin/SystemStatus'),
  Settings: () => import('../features/admin/Settings'),
  // onboarding: the one setup checklist, the invitation accept page, the platform console
  SetupPage: () => import('../features/onboarding/SetupPage'),
  AcceptInvite: () => import('../features/auth/AcceptInvite'),
  // self-serve trial: sign-up, e-mail verification, the trial and full-platform page
  Signup: () => import('../features/auth/Signup'),
  SignupVerify: () => import('../features/auth/SignupVerify'),
  WorkspaceAccess: () => import('../features/subscription/WorkspaceAccessPage'),
  PlatformConsole: () => import('../features/platform/PlatformConsole'),
  // beta: the guided preview of AI-led reporting (sample data only)
  FutureReporting: () => import('../features/future/FutureReporting'),
  NotFound: () => import('./NotFound'),
} satisfies Record<string, () => Promise<{ default: ComponentType<never> }>>

export type PageKey = keyof typeof PAGES

export interface RouteDef {
  path: string
  page: PageKey | 'MyDay'
  props?: Record<string, unknown>
}

/** Authenticated pages (inside AppShell). `/` is MyDay, imported eagerly. */
export const APP_ROUTES: RouteDef[] = [
  { path: '/', page: 'MyDay' },
  // work
  { path: '/my-tasks', page: 'MyTasks' },
  { path: '/work/calendar', page: 'WorkCalendar' },
  { path: '/inbox', page: 'Notifications' },
  { path: '/workflow', page: 'Workflow' },
  { path: '/workflow/review', page: 'WorkflowQueue', props: { kind: 'review' } },
  { path: '/workflow/approval', page: 'WorkflowQueue', props: { kind: 'approval' } },
  { path: '/workflow/sections', page: 'WorkflowQueue', props: { kind: 'sections' } },
  { path: '/workflow/signatures', page: 'WorkflowQueue', props: { kind: 'signatures' } },
  // reports
  { path: '/reports', page: 'ReportsHome' },
  { path: '/reports/library', page: 'ContentIndex' },
  { path: '/reports/ixbrl', page: 'IXBRLPreview' },
  { path: '/reports/auditor', page: 'AuditorView' },
  { path: '/reports/ai', page: 'AIReport' },
  { path: '/reports/:reportId', page: 'ReportBuilder' },
  { path: '/reports/:reportId/read', page: 'ReportReader' },
  { path: '/disclosure-editor/:frameworkId', page: 'DisclosureEditor' },
  // data
  { path: '/data/spreadsheet', page: 'DataEntrySpreadsheet' },
  { path: '/data/entry/:questionId', page: 'DataEntry' },
  { path: '/data/evidence', page: 'EvidenceLibrary' },
  { path: '/data/connectors', page: 'Connectors' },
  { path: '/data/connectors/:id', page: 'ConnectorDetail' },
  { path: '/data/green-ledger', page: 'GreenLedger' },
  { path: '/data/ef-library', page: 'EFLibrary' },
  { path: '/data/anomalies', page: 'AnomalyDetection' },
  { path: '/calculators', page: 'Calculators' },
  { path: '/calculators/scope3', page: 'Scope3Calculators' },
  { path: '/calculators/pcaf', page: 'PcafPortfolio' },
  // analytics
  { path: '/analytics', page: 'Analytics' },
  { path: '/aggregator', page: 'GroupRollup' },
  // organisation + admin
  { path: '/setup', page: 'SetupPage' },
  { path: '/admin/assignments', page: 'AssignmentManager' },
  { path: '/admin/periods', page: 'ReportingPeriods' },
  { path: '/admin/materiality', page: 'Materiality' },
  { path: '/admin/targets', page: 'ClimateTargets' },
  { path: '/admin/data-standard', page: 'DataStandard' },
  { path: '/admin/gwp', page: 'GWPValues' },
  { path: '/admin/users', page: 'UsersRoles' },
  { path: '/admin/scim', page: 'ScimTokens' },
  { path: '/admin/api-keys', page: 'ApiKeys' },
  { path: '/admin/system-status', page: 'SystemStatus' },
  { path: '/admin/audit', page: 'AuditLog' },
  { path: '/admin/audit-chain', page: 'AuditChain' },
  { path: '/settings', page: 'Settings' },
  { path: '/settings/workspace-access', page: 'WorkspaceAccess' },
  // beta
  { path: '/future', page: 'FutureReporting' },
]

/**
 * The platform console (Nexus staff). Rendered without the tenant shell; an
 * operator session sees only these routes (App.tsx).
 */
export const CONSOLE_ROUTES: RouteDef[] = [{ path: '/console', page: 'PlatformConsole' }]

/**
 * Token-gated public pages (no login, no shell). `/register?token=` (accept an
 * invitation) and the self-serve sign-up (`/signup`, `/signup/verify`) are
 * handled in App.tsx like /login.
 */
export const PUBLIC_ROUTES: RouteDef[] = [
  { path: '/verify/:token', page: 'VerifyReport' },
  { path: '/assure/:token', page: 'AuditorUpload' },
  { path: '/public/report/:token', page: 'PublicReport' },
]

/** Every URL the SPA serves (injected into features via <RouteTableProvider>, src/lib/routeAccess). */
export const SERVED_PATHS: readonly string[] = [...APP_ROUTES, ...PUBLIC_ROUTES].map((r) => r.path)

/** Old and alias URLs → canonical URL. Targets are always canonical (no chains); the query string and hash carry over (App.tsx). */
export const REDIRECTS: Record<string, string> = {
  // aliases collapsed to one canonical URL
  '/my-day': '/',
  '/dashboard': '/',
  '/work/review': '/workflow/review',
  '/work/approval': '/workflow/approval',
  '/reports/index': '/reports/library',
  '/data/pcaf': '/calculators/pcaf',
  '/data/entry/spreadsheet': '/data/spreadsheet',
  '/admin/ef-library': '/data/ef-library',
  '/data/standard': '/admin/data-standard',
  '/analytics/anomalies': '/data/anomalies',
  '/admin/settings': '/settings',
  '/admin/blockchain': '/admin/audit-chain',
  '/admin/audit/blockchain': '/admin/audit-chain',
  // pages removed in favour of the live implementation
  '/reports/templates': '/admin/assignments',
  '/reports/performance': '/reports',
  '/reports/preview': '/reports',
  '/admin/org/legacy': '/setup',
  '/admin/org': '/setup',
  '/data': '/data/spreadsheet',
  '/data/org-setup': '/setup',
  // the two setup surfaces replaced by the one checklist
  '/welcome': '/setup',
  '/onboarding': '/setup',
  '/data/measured': '/data/spreadsheet',
  '/data/entities': '/admin/assignments',
  '/data/raw-supplier': '/data/connectors',
  '/data/upload': '/data/connectors',
  '/data/entry': '/my-tasks',
  '/disclosure-editor': '/reports/library',
  // older URLs
  '/questionnaires': '/reports',
  '/frameworks': '/reports',
  '/frameworks/status': '/reports',
  '/reporting': '/reports',
  '/ai-report': '/reports/ai',
  '/carbon': '/calculators',
  '/calculator': '/calculators',
  '/calculator/results': '/calculators',
  '/collect/entities': '/admin/assignments',
  '/collect/suppliers': '/data/connectors',
  '/analytics/assurance': '/analytics',
  '/analytics/audit': '/admin/audit',
}

const lazyCache = new Map<string, ComponentType<Record<string, unknown>>>()

/** One React.lazy component per page key (stable across renders). */
export function lazyPage(key: PageKey): ComponentType<Record<string, unknown>> {
  let c = lazyCache.get(key)
  if (!c) {
    c = lazy(PAGES[key] as () => Promise<{ default: ComponentType<Record<string, unknown>> }>)
    lazyCache.set(key, c)
  }
  return c
}
