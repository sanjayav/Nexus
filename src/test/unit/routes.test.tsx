/**
 * Route table gate: one canonical URL per page, no dead sidebar links, no
 * redirect chains, and every page module evaluates cleanly.
 */
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, matchPath } from 'react-router-dom'
import { canAccessRoute } from '../../../shared/access'
import RouteGuard from '../../app/RouteGuard'
import { APP_ROUTES, PAGES, PUBLIC_ROUTES, REDIRECTS } from '../../app/routes'
import { ADMIN_TRAY, NAV, ROUTE_TITLES, canSee } from '../../app/shell/navigation'
import { ROLE_CATALOG, type PlatformRole } from '../../lib/rbac'
import { endSession, setToken } from '../../lib/session'
import { TestProviders } from '../providers'

const routePaths = [...APP_ROUTES, ...PUBLIC_ROUTES].map((r) => r.path)
const isRoute = (url: string) => routePaths.some((p) => matchPath({ path: p, end: true }, url))

describe('route table', () => {
  it('has no duplicate paths and no path that is also a redirect', () => {
    expect(new Set(routePaths).size).toBe(routePaths.length)
    for (const from of Object.keys(REDIRECTS)) expect(routePaths).not.toContain(from)
  })

  it('maps each page to exactly one URL (aliases are redirects)', () => {
    const byPage = new Map<string, string[]>()
    for (const r of APP_ROUTES) {
      const key = `${r.page}:${JSON.stringify(r.props ?? {})}`
      byPage.set(key, [...(byPage.get(key) ?? []), r.path])
    }
    for (const [page, paths] of byPage) expect({ page, paths }).toEqual({ page, paths: [paths[0]] })
  })

  it('redirects straight to a canonical route (no chains, no dead targets)', () => {
    for (const [from, to] of Object.entries(REDIRECTS)) {
      expect({ from, to, routed: isRoute(to) }).toEqual({ from, to, routed: true })
    }
  })

  it('links every sidebar, admin-tray and title entry to a real route', () => {
    const navPaths = [
      ...NAV.flatMap((g) => g.items.map((i) => i.path)),
      ...ADMIN_TRAY.map((i) => i.path),
      ...Object.keys(ROUTE_TITLES),
    ]
    for (const p of navPaths) expect({ path: p, routed: isRoute(p) }).toEqual({ path: p, routed: true })
  })

  it.each(Object.keys(PAGES))('page module %s imports cleanly', async (key) => {
    const mod = await PAGES[key as keyof typeof PAGES]()
    expect(typeof mod.default).toBe('function')
  })
})

describe('route guard (shared/access ROUTE_PERMISSIONS)', () => {
  const personas = Object.keys(ROLE_CATALOG) as PlatformRole[]

  it.each(personas)('every sidebar and admin-tray link shown to %s opens for its catalogue permissions', (persona) => {
    const perms = ROLE_CATALOG[persona].permissions
    const visible = [
      ...NAV.filter((g) => canSee(persona, g.roles)).flatMap((g) => g.items.filter((i) => canSee(persona, i.roles))),
      ...ADMIN_TRAY.filter((i) => canSee(persona, i.roles)),
    ].map((i) => i.path)
    const blocked = visible.filter((p) => !canAccessRoute(perms, p))
    expect({ persona, blocked }).toEqual({ persona, blocked: [] })
  })

  it('refuses /admin/users to a data contributor and opens it to an organisation admin', () => {
    expect(canAccessRoute(ROLE_CATALOG.data_contributor.permissions, '/admin/users')).toBe(false)
    expect(canAccessRoute(ROLE_CATALOG.platform_admin.permissions, '/admin/users')).toBe(true)
  })

  it('denies every route to a session without permissions', () => {
    for (const r of APP_ROUTES) expect(canAccessRoute([], r.path.replace(/:[^/]+/g, 'x'))).toBe(false)
  })
})

describe('<RouteGuard>', () => {
  function renderAt(path: string, permissions: string[]) {
    localStorage.setItem(
      'aeiforo_auth_user',
      JSON.stringify({ email: 'u@example.com', name: 'U', role: 'FM', tenantId: 'o1', permissions }),
    )
    setToken('test-token')
    return render(
      <MemoryRouter initialEntries={[path]}>
        <TestProviders>
          <Routes>
            <Route
              path="/admin/users"
              element={
                <RouteGuard>
                  <p>users page</p>
                </RouteGuard>
              }
            />
          </Routes>
        </TestProviders>
      </MemoryRouter>,
    )
  }
  afterEach(() => endSession('signed_out'))

  it('shows the 403 page with a link home when the role lacks the permission', () => {
    renderAt('/admin/users', ROLE_CATALOG.data_contributor.permissions)
    expect(screen.getByTestId('forbidden-page')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: "You don't have access to this page" })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Go to my home page/ })).toBeInTheDocument()
    expect(screen.queryByText('users page')).toBeNull()
  })

  it('renders the page when the role holds the permission', () => {
    renderAt('/admin/users', ROLE_CATALOG.platform_admin.permissions)
    expect(screen.getByText('users page')).toBeInTheDocument()
  })
})
