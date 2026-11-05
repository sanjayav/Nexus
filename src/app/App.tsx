import { Suspense, createElement, useEffect, useRef } from 'react'
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom'
import AppToaster from '../ui/Toaster'
import AppShell from './shell/AppShell'
import ProductTour from './shell/ProductTour'
import RouteLoader from './RouteLoader'
import ErrorBoundary from './ErrorBoundary'
import { APP_ROUTES, CONSOLE_ROUTES, PUBLIC_ROUTES, REDIRECTS, lazyPage, type RouteDef } from './routes'
import { useAuth } from '../features/auth/AuthContext'
import { setToken } from '../lib/api'
// Sign-in and the post-login home are eager so neither flashes a loader;
// every other page is a lazy chunk (see routes.tsx).
import Login from '../features/auth/Login'
import ForgotPassword from '../features/auth/ForgotPassword'
import ResetPassword from '../features/auth/ResetPassword'
import MyDay from '../features/home/MyDay'

const NotFound = lazyPage('NotFound')
const AcceptInvite = lazyPage('AcceptInvite')
const PUBLIC_PREFIXES = PUBLIC_ROUTES.map(r => r.path.split('/:')[0] + '/')

function elementFor(r: RouteDef) {
  if (r.page === 'MyDay') return <MyDay />
  return createElement(lazyPage(r.page), r.props)
}

const redirectRoutes = Object.entries(REDIRECTS).map(([from, to]) => (
  <Route key={from} path={from} element={<Navigate to={to} replace />} />
))

function AppRoutes() {
  const location = useLocation()
  const { isAuthenticated, user, refreshUser } = useAuth()
  const ssoHandled = useRef(false)

  // SSO callback hand-off: the WorkOS callback redirects to "/?sso_token=...".
  // Persist the token, hydrate the user via /api/auth/me, and strip the token
  // from the URL so it doesn't linger in history / referrers.
  useEffect(() => {
    if (ssoHandled.current) return
    const search = new URLSearchParams(window.location.search)
    const ssoToken = search.get('sso_token')
    if (!ssoToken) return
    ssoHandled.current = true
    setToken(ssoToken)
    search.delete('sso_token')
    const cleaned = window.location.pathname + (search.toString() ? `?${search}` : '') + window.location.hash
    window.history.replaceState({}, '', cleaned)
    void refreshUser()
  }, [refreshUser])

  const path = location.pathname
  if (path === '/login') return isAuthenticated ? <Navigate to="/" replace /> : <Login />
  if (path === '/forgot-password') return <ForgotPassword />
  if (path === '/reset-password') return <ResetPassword />
  if (path === '/register') return <Suspense fallback={<RouteLoader />}><AcceptInvite /></Suspense>

  // Token-gated public pages: no login, no shell.
  if (PUBLIC_PREFIXES.some(p => path.startsWith(p))) {
    return (
      <Suspense fallback={<RouteLoader />}>
        <Routes>
          {PUBLIC_ROUTES.map(r => <Route key={r.path} path={r.path} element={elementFor(r)} />)}
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
    )
  }

  if (!isAuthenticated) return <Navigate to="/login" replace />

  // Nexus staff (platform operators) get the platform console only — a
  // separate surface with no tenant shell and no tenant data.
  if (user?.isPlatformOperator && (user.roles ?? []).length === 0) {
    return (
      <Suspense fallback={<RouteLoader />}>
        <Routes>
          {CONSOLE_ROUTES.map(r => <Route key={r.path} path={r.path} element={elementFor(r)} />)}
          <Route path="*" element={<Navigate to="/console" replace />} />
        </Routes>
      </Suspense>
    )
  }

  return (
    <AppShell>
      {/* First-run product tour; per-user, hidden forever once completed or skipped.
          Not over the setup checklist, which is itself the guided first run. */}
      {user && path !== '/setup' && <ProductTour userId={user.id ?? user.email} />}
      <Suspense fallback={<RouteLoader />}>
        <Routes>
          {APP_ROUTES.map(r => <Route key={r.path} path={r.path} element={elementFor(r)} />)}
          {redirectRoutes}
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
    </AppShell>
  )
}

export default function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <AppRoutes />
        {/* Global feedback surface, mounted once: toasts (`ui/toast` → notify)
            plus the host behind useConfirm(). */}
        <AppToaster />
      </BrowserRouter>
    </ErrorBoundary>
  )
}
