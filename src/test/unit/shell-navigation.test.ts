/**
 * Navigation is decided by permissions alone (app/shell/navigation.ts). This
 * file pins what every built-in role and a tenant-defined role see in the
 * sidebar, the tabs inside each destination and what sits behind the gear,
 * so a change to a gate or to a role's permissions shows up here as a diff.
 */
import {
  SECTION_QUEUE_PERMISSIONS,
  SYSTEM_ROLES,
  TENANT_ROLE_SLUGS,
  canAccessRoute,
  type SystemRoleSlug,
} from '../../../shared/access'
import {
  DESTINATIONS,
  FUTURE,
  NAV_PATHS,
  SETTINGS,
  isFocusRoute,
  resolveHub,
  routeTitleFor,
  visibleDestinations,
  visibleFuture,
  visibleSettings,
  type ResolvedDestination,
} from '../../app/shell/navigation'

const permsOf = (slug: SystemRoleSlug) => [...SYSTEM_ROLES[slug].permissions]

/** `destination: tab, tab(group page+group page)` per destination. */
function describeNav(perms: readonly string[]): string[] {
  const line = (d: ResolvedDestination) =>
    `${d.key}: ${d.tabs.map((t) => (t.links.length ? `${t.id}(${t.links.map((l) => l.id).join('+')})` : t.id)).join(', ')}`
  const settings = visibleSettings(perms)
  return [...visibleDestinations(perms).map(line), ...(settings ? [line(settings)] : [])]
}

/** A tenant's own read-only role for the board office (no system slug). */
const ESG_READER = [
  'dashboard.view',
  'reports.view',
  'reports.signoff',
  'analytics.view',
  'aggregator.view',
  'audit.view',
]

const ALL_SETTINGS =
  'settings: organisation, people(users+scim), reference(ef+gwp+standard), developer(api-keys+status), trust(audit+chain), access'

const EXPECTED: Record<string, string[]> = {
  platform_admin: [
    'home: my-day, messages, calendar',
    'plan: setup, cycles, materiality, assignments, targets',
    'collect: tasks, bulk, evidence, sources, calculators(activity+scope3+pcaf), ledger, checks',
    'review: queue(review+approval+sections+signatures), progress, rollup',
    'report: reports, index, ai, outputs, assurance',
    'insights: analytics, anomalies, rollup, targets',
    ALL_SETTINGS,
  ],
  group_sustainability_officer: [
    'home: my-day, messages, calendar',
    'plan: cycles, materiality, assignments',
    'collect: tasks, bulk, evidence, sources, calculators(activity+scope3+pcaf), ledger, checks',
    'review: queue(review+approval+sections), progress, rollup',
    'report: reports, index, ai, outputs, assurance',
    'insights: analytics, anomalies, rollup, targets',
    'settings: reference(ef+standard), trust(audit+chain), access',
  ],
  report_owner: [
    'home: my-day, messages, calendar',
    'plan: cycles, materiality, assignments',
    'collect: tasks, bulk, evidence, sources, calculators(activity+scope3+pcaf), ledger, checks',
    'review: queue(review+sections), progress, rollup',
    'report: reports, index, ai, outputs, assurance',
    'insights: analytics, anomalies, rollup, targets',
    'settings: reference(ef+standard), trust(audit+chain), access',
  ],
  board_signatory: [
    'home: my-day, messages',
    'review: queue(signatures), progress, rollup',
    'report: reports, index, outputs, assurance',
    'insights: analytics, rollup, targets',
    'settings: trust(audit+chain)',
  ],
  subsidiary_lead: [
    'home: my-day, messages, calendar',
    'plan: cycles, materiality, assignments',
    'collect: tasks, bulk, evidence, sources, calculators(activity+scope3+pcaf), ledger, checks',
    'review: queue(review+sections), progress, rollup',
    'report: reports, index',
    'insights: analytics, anomalies, rollup, targets',
    'settings: reference(ef+standard)',
  ],
  plant_manager: [
    'home: my-day, messages, calendar',
    'plan: cycles, materiality, assignments',
    'collect: tasks, bulk, evidence, sources, calculators(activity+scope3+pcaf), ledger, checks',
    'review: queue(review+sections), progress',
    'report: reports, index',
    'insights: analytics, anomalies, targets',
    'settings: reference(ef+standard)',
  ],
  // Authors: Home (with their to-dos, since Collect is not theirs), their sections queue, and Report with AI drafting.
  section_author: [
    'home: my-day, tasks, messages, calendar',
    'review: queue(sections), progress',
    'report: reports, index, ai',
  ],
  narrative_owner: [
    'home: my-day, tasks, messages, calendar',
    'review: queue(sections), progress',
    'report: reports, index, ai',
  ],
  // Contributors: Home, Collect and a read-only Report.
  data_contributor: [
    'home: my-day, messages, calendar',
    'collect: tasks, bulk, evidence, sources, calculators(activity+scope3+pcaf), ledger',
    'report: reports, index',
  ],
  // Auditors: Home, Report, Insights; the audit trail behind the gear.
  auditor: [
    'home: my-day, messages',
    'report: reports, index, outputs, assurance',
    'insights: analytics, anomalies, rollup, targets',
    'settings: trust(audit+chain)',
  ],
  viewer: ['home: my-day, messages, calendar', 'report: reports, index', 'insights: analytics, anomalies, targets'],
  esg_reader: [
    'home: my-day, messages',
    'review: queue(signatures), rollup',
    'report: reports, index, outputs, assurance',
    'insights: analytics, rollup, targets',
    'settings: trust(audit+chain)',
  ],
}

describe('navigation per role', () => {
  it('covers every tenant role in the catalogue', () => {
    expect(Object.keys(EXPECTED).sort()).toEqual([...TENANT_ROLE_SLUGS, 'esg_reader'].sort())
  })

  it.each(TENANT_ROLE_SLUGS)('%s sees exactly its destinations, tabs and settings', (slug) => {
    expect(describeNav(permsOf(slug))).toEqual(EXPECTED[slug])
  })

  it('a tenant-defined role gets the navigation its permissions describe', () => {
    expect(describeNav(ESG_READER)).toEqual(EXPECTED.esg_reader)
  })

  it('never shows more than the six destinations, in cycle order', () => {
    expect(DESTINATIONS.map((d) => d.key)).toEqual(['home', 'plan', 'collect', 'review', 'report', 'insights'])
    expect(visibleDestinations(permsOf('platform_admin')).map((d) => d.key)).toEqual(DESTINATIONS.map((d) => d.key))
  })

  it('shows nothing to a session without permissions', () => {
    expect(describeNav([])).toEqual([])
  })

  it.each([...TENANT_ROLE_SLUGS, 'esg_reader'])('every link shown to %s opens under the route guard', (slug) => {
    const perms = slug === 'esg_reader' ? ESG_READER : permsOf(slug as SystemRoleSlug)
    const settings = visibleSettings(perms)
    const shown = [...visibleDestinations(perms), ...(settings ? [settings] : [])].flatMap((d) => [
      d.path,
      ...d.tabs.flatMap((t) => [t.path, ...t.links.map((l) => l.path)]),
    ])
    expect(shown.filter((p) => !canAccessRoute(perms, p))).toEqual([])
  })

  it('reviewers and approvers reach their queues from the sidebar', () => {
    const review = (slug: SystemRoleSlug) => visibleDestinations(permsOf(slug)).find((d) => d.key === 'review')
    expect(review('subsidiary_lead')?.path).toBe('/workflow/review')
    expect(review('group_sustainability_officer')?.tabs[0].links.map((l) => l.path)).toEqual([
      '/workflow/review',
      '/workflow/approval',
      '/workflow/sections',
    ])
    expect(review('board_signatory')?.path).toBe('/workflow/signatures')
  })

  it('authors reach their report sections in one click', () => {
    for (const slug of ['section_author', 'narrative_owner'] as const) {
      const review = visibleDestinations(permsOf(slug)).find((d) => d.key === 'review')
      expect(review?.path, slug).toBe('/workflow/sections')
      expect(resolveHub('/workflow/sections', permsOf(slug))?.link?.id).toBe('sections')
    }
  })

  /**
   * The sections queue lists what a person owns or reviews. The server lets a
   * section's reviewer decide with any of SECTION_QUEUE_PERMISSIONS
   * (server/reports/lifecycle.ts canReviewSection) and fills the payload for
   * the same people (server/dashboard/home.ts): the route guard and the
   * navigation must agree with that list, permission by permission.
   */
  it.each(SECTION_QUEUE_PERMISSIONS)('the sections queue opens and is linked for a holder of %s alone', (perm) => {
    const perms = ['dashboard.view', 'reports.view', perm]
    expect(canAccessRoute(perms, '/workflow/sections')).toBe(true)
    const review = visibleDestinations(perms).find((d) => d.key === 'review')
    expect(review?.tabs.flatMap((t) => t.links.map((l) => l.id))).toContain('sections')
  })

  it.each([...TENANT_ROLE_SLUGS])('%s: sections link, route guard and server rule agree', (slug) => {
    const perms = permsOf(slug)
    const entitled = SECTION_QUEUE_PERMISSIONS.some((p) => perms.includes(p))
    expect(canAccessRoute(perms, '/workflow/sections')).toBe(entitled)
    const linked = visibleDestinations(perms).some((d) =>
      d.tabs.some((t) => t.links.some((l) => l.path === '/workflow/sections')),
    )
    expect(linked).toBe(entitled)
  })

  it('AI drafting is offered to whoever the drafting API accepts: reports.view plus create or author', () => {
    const tabs = (perms: string[]) =>
      visibleDestinations(perms)
        .find((d) => d.key === 'report')
        ?.tabs.map((t) => t.id) ?? []
    expect(tabs(['reports.view', 'reports.author'])).toContain('ai')
    expect(tabs(['reports.view', 'reports.create'])).toContain('ai')
    expect(tabs(['reports.view'])).not.toContain('ai')
    // Without reports.view the API refuses (api/ai/draft.ts) and the route guard hides the page.
    expect(tabs(['dashboard.view', 'reports.author'])).not.toContain('ai')
  })

  it('settings holds every admin page, grouped', () => {
    expect(SETTINGS.tabs.map((t) => t.id)).toEqual([
      'organisation',
      'people',
      'reference',
      'developer',
      'trust',
      'access',
    ])
  })
})

describe('Future Reporting (beta)', () => {
  it('sits outside the six destinations and Settings', () => {
    expect(DESTINATIONS.map((d) => d.key)).not.toContain(FUTURE.key)
    expect(FUTURE.tabs.map((t) => t.path)).toEqual(['/future'])
    expect(NAV_PATHS).toContain('/future')
  })

  it.each([...TENANT_ROLE_SLUGS])('is offered to %s and opens under the route guard', (slug) => {
    const perms = permsOf(slug)
    expect(visibleFuture(perms)?.path).toBe('/future')
    expect(canAccessRoute(perms, '/future')).toBe(true)
  })

  it('is offered to a tenant-defined role, and to nobody without permissions', () => {
    expect(visibleFuture(ESG_READER)?.path).toBe('/future')
    expect(visibleFuture([])).toBeNull()
    expect(visibleFuture(['platform.tenants'])).toBeNull()
  })

  it('is its own hub with a single page, so no tab bar shows', () => {
    const m = resolveHub('/future', permsOf('data_contributor'))
    expect([m?.destination.key, m?.tab.id, m?.destination.tabs.length]).toEqual(['future', 'preview', 1])
    expect(routeTitleFor('/future')).toEqual({ section: 'shell.nav.future', title: 'shell.nav.tabs.futurePreview' })
    expect(isFocusRoute('/future')).toBe(false)
  })
})

describe('resolveHub', () => {
  const admin = permsOf('platform_admin')

  it('finds the destination, tab and grouped page for a URL', () => {
    const m = resolveHub('/calculators/scope3', admin)
    expect([m?.destination.key, m?.tab.id, m?.link?.id]).toEqual(['collect', 'calculators', 'scope3'])
    expect(resolveHub('/workflow/approval', admin)?.link?.id).toBe('approval')
    expect(resolveHub('/workflow', admin)?.tab.id).toBe('progress')
    expect(resolveHub('/', admin)?.tab.id).toBe('my-day')
  })

  it('keeps detail pages with their parent tab', () => {
    expect(resolveHub('/reports/r-123', admin)?.tab.id).toBe('reports')
    expect(resolveHub('/reports/library', admin)?.tab.id).toBe('index')
    expect(resolveHub('/disclosure-editor/gri', admin)?.tab.id).toBe('index')
    expect(resolveHub('/data/entry/q-1', admin)?.tab.id).toBe('tasks')
    expect(resolveHub('/data/connectors/c-1', admin)?.tab.id).toBe('sources')
    expect(resolveHub('/settings/workspace-access', admin)?.tab.id).toBe('access')
    expect(resolveHub('/settings', admin)?.tab.id).toBe('organisation')
  })

  it('a page that sits in two hubs stays in the hub the user came from', () => {
    expect(resolveHub('/data/anomalies', admin)?.destination.key).toBe('collect')
    expect(resolveHub('/data/anomalies', admin, 'insights')?.destination.key).toBe('insights')
    expect(resolveHub('/aggregator', admin)?.destination.key).toBe('review')
    expect(resolveHub('/aggregator', admin, 'insights')?.destination.key).toBe('insights')
    expect(resolveHub('/admin/targets', admin, 'insights')?.tab.id).toBe('targets')
    // A preference for a hub that does not hold the page changes nothing.
    expect(resolveHub('/reports', admin, 'insights')?.destination.key).toBe('report')
  })

  it("puts an author's to-dos under Home and a contributor's under Collect", () => {
    expect(resolveHub('/my-tasks', permsOf('section_author'))?.destination.key).toBe('home')
    expect(resolveHub('/my-tasks', permsOf('data_contributor'))?.destination.key).toBe('collect')
  })

  it('is null for a URL outside the session’s navigation', () => {
    expect(resolveHub('/admin/users', permsOf('data_contributor'))).toBeNull()
    expect(resolveHub('/nowhere', admin)).toBeNull()
  })
})

describe('route titles', () => {
  it('names a URL by destination and page, whoever asks', () => {
    expect(routeTitleFor('/reports/auditor')).toEqual({
      section: 'shell.nav.report',
      title: 'shell.nav.tabs.assurance',
    })
    expect(routeTitleFor('/reports')?.title).toBe('shell.nav.tabs.reports')
    expect(routeTitleFor('/my-tasks')?.section).toBe('shell.nav.collect')
    expect(routeTitleFor('/admin/gwp')).toEqual({ section: 'shell.nav.settings', title: 'shell.nav.tabs.gwp' })
  })

  it('falls back to the longest matching parent', () => {
    expect(routeTitleFor('/reports/ixbrl/abc')?.title).toBe('shell.nav.tabs.outputs')
    expect(routeTitleFor('/nowhere')).toBeUndefined()
  })
})

describe('focus routes', () => {
  it('hides the hub tab bar on editors and readers only', () => {
    for (const p of ['/reports/r-1', '/reports/r-1/read', '/disclosure-editor/gri', '/data/entry/q-1'])
      expect(isFocusRoute(p), p).toBe(true)
    for (const p of ['/reports', '/reports/library', '/reports/ai', '/reports/ixbrl', '/reports/auditor', '/my-tasks'])
      expect(isFocusRoute(p), p).toBe(false)
  })
})
