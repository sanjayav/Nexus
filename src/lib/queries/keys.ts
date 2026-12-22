/**
 * Query-key factory — the one list of cache keys. Keys are arrays that start
 * with a domain, so a whole domain can be invalidated at once:
 *
 *   queryClient.invalidateQueries({ queryKey: queryKeys.org.all })   // entities, members, periods…
 *
 * Feature modules add their own factory next to their api.ts (e.g.
 * `scimKeys` in features/admin/queries.ts) using the same shape:
 * `[domain, …specifics]`. Never build key arrays inline in a page.
 */
export const queryKeys = {
  session: {
    all: ['session'] as const,
    me: () => ['session', 'me'] as const,
  },
  org: {
    all: ['org'] as const,
    entities: () => ['org', 'entities'] as const,
    members: () => ['org', 'members'] as const,
    periods: () => ['org', 'periods'] as const,
    enabledFrameworks: () => ['org', 'enabled-frameworks'] as const,
    settings: () => ['org', 'settings'] as const,
    brand: () => ['org', 'brand'] as const,
    reportingYear: () => ['org', 'reporting-year'] as const,
  },
  assignments: {
    all: ['assignments'] as const,
    list: () => ['assignments', 'list'] as const,
    mine: () => ['assignments', 'mine'] as const,
  },
  /** The people directory — shared by /admin/users and the setup steps. */
  users: {
    all: ['users'] as const,
    list: () => ['users', 'list'] as const,
  },
  roles: {
    all: ['roles'] as const,
    list: () => ['roles', 'list'] as const,
  },
  invitations: {
    all: ['invitations'] as const,
    list: () => ['invitations', 'list'] as const,
  },
  /** The setup checklist (/setup and the sidebar card); invitations and units feed it. */
  setup: {
    all: ['setup'] as const,
    checklist: () => ['setup', 'checklist'] as const,
  },
  /** The caller's notifications: the shell's unread badge and the /inbox lists. */
  notifications: {
    all: ['notifications'] as const,
    unread: () => ['notifications', 'unread'] as const,
    inbox: () => ['notifications', 'inbox'] as const,
    inboxList: (kind: string) => ['notifications', 'inbox', kind] as const,
  },
  /** The persona-home payload (GET /api/dashboard/home): one request shared by every reader. */
  home: {
    all: ['home'] as const,
    payload: () => ['home', 'payload'] as const,
  },
  /** Assurance engagements — the publish centre and the auditor view read the same list. */
  assurance: {
    all: ['assurance-requests'] as const,
    list: (periodId: string | null = null) => ['assurance-requests', 'list', periodId] as const,
  },
} as const
