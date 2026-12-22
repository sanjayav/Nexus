/**
 * Route table gate: one canonical URL per page, no dead sidebar links, no
 * redirect chains, and every page module evaluates cleanly.
 */
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, matchPath, useLocation } from 'react-router-dom'
import { canAccessRoute } from '../../../shared/access'
import RouteGuard from '../../app/RouteGuard'
import RedirectTo from '../../app/RedirectTo'
import { APP_ROUTES, PAGES, PUBLIC_ROUTES, REDIRECTS } from '../../app/routes'
import { NAV_PATHS } from '../../app/shell/navigation'
import { SPINE_ROUTES } from '../../lib/journey'
import { ROLE_CATALOG } from '../../lib/rbac'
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

  it('links every navigation entry and every cycle-spine stage to a real route', () => {
    expect(NAV_PATHS.length).toBeGreaterThan(30)
    for (const p of [...NAV_PATHS, ...Object.values(SPINE_ROUTES).flat()])
      expect({ path: p, routed: isRoute(p) }).toEqual({ path: p, routed: true })
  })

  it('reaches every authenticated page from the navigation (detail pages through their parent)', () => {
    const DETAIL = /:/ // parameterised pages open from a list
    const orphans = APP_ROUTES.map((r) => r.path).filter((p) => !DETAIL.test(p) && !NAV_PATHS.includes(p))
    expect(orphans).toEqual([])
  })

  it.each(Object.keys(PAGES))('page module %s imports cleanly', async (key) => {
    const mod = await PAGES[key as keyof typeof PAGES]()
    expect(typeof mod.default).toBe('function')
  })
})

describe('route guard (shared/access ROUTE_PERMISSIONS)', () => {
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

describe('<RedirectTo>', () => {
  function Where() {
    const { pathname, search, hash } = useLocation()
    return <p>{`${pathname}${search}${hash}`}</p>
  }

  it.each([
    ['/work/review?scope=all', '/workflow/review?scope=all'],
    ['/admin/settings?tab=security#mfa', '/settings?tab=security#mfa'],
    ['/data/entry?open=a1', '/my-tasks?open=a1'],
    ['/my-day', '/'],
  ])('%s lands on %s with its query string and hash', (from, to) => {
    render(
      <MemoryRouter initialEntries={[from]}>
        <Routes>
          {Object.entries(REDIRECTS).map(([path, target]) => (
            <Route key={path} path={path} element={<RedirectTo to={target} />} />
          ))}
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>,
    )
    expect(screen.getByText(to)).toBeInTheDocument()
  })
})
