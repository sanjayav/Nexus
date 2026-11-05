/**
 * Route table gate: one canonical URL per page, no dead sidebar links, no
 * redirect chains, and every page module evaluates cleanly.
 */
import { matchPath } from 'react-router-dom'
import { APP_ROUTES, PAGES, PUBLIC_ROUTES, REDIRECTS } from '../../app/routes'
import { ADMIN_TRAY, NAV, ROUTE_TITLES } from '../../app/shell/navigation'

const routePaths = [...APP_ROUTES, ...PUBLIC_ROUTES].map(r => r.path)
const isRoute = (url: string) => routePaths.some(p => matchPath({ path: p, end: true }, url))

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
    const navPaths = [...NAV.flatMap(g => g.items.map(i => i.path)), ...ADMIN_TRAY.map(i => i.path), ...Object.keys(ROUTE_TITLES)]
    for (const p of navPaths) expect({ path: p, routed: isRoute(p) }).toEqual({ path: p, routed: true })
  })

  it.each(Object.keys(PAGES))('page module %s imports cleanly', async (key) => {
    const mod = await PAGES[key as keyof typeof PAGES]()
    expect(typeof mod.default).toBe('function')
  })
})
