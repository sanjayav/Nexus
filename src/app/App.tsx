import { Suspense, createElement, useEffect, type ReactNode } from 'react'
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom'
import AppToaster from '../ui/Toaster'
import AppShell from './shell/AppShell'
import { ShellBanner } from './shell/ShellBanner'
import ProductTour from './shell/ProductTour'
import RouteLoader from './RouteLoader'
import ErrorBoundary from './ErrorBoundary'
import RouteGuard from './RouteGuard'
import RedirectTo from './RedirectTo'
import { APP_ROUTES, CONSOLE_ROUTES, PUBLIC_ROUTES, REDIRECTS, SERVED_PATHS, lazyPage, type RouteDef } from './routes'
import { RouteTableProvider } from '../lib/RouteTableProvider'
import { isConsoleOnly, isPublicDemo, useAuth } from '../lib/session'
import { useSsoHandoff } from './useSsoHandoff'
// Sign-in and the post-login home are eager so neither flashes a loader;
// every other page is a lazy chunk (see routes.tsx).
import Login from '../features/auth/Login'
import ForgotPassword from '../features/auth/ForgotPassword'
import ResetPassword from '../features/auth/ResetPassword'
import MyDay from '../features/home/MyDay'
import TrialNotices from '../features/subscription/TrialNotices'
import DemoNotices from '../features/subscription/DemoNotices'

const NotFound = lazyPage('NotFound')
const AcceptInvite = lazyPage('AcceptInvite')
const Signup = lazyPage('Signup')
const SignupVerify = lazyPage('SignupVerify')
const PUBLIC_PREFIXES = PUBLIC_ROUTES.map((r) => r.path.split('/:')[0] + '/')

function elementFor(r: RouteDef) {
  if (r.page === 'MyDay') return <MyDay />
  return createElement(lazyPage(r.page), r.props)
}

const redirectRoutes = Object.entries(REDIRECTS).map(([from, to]) => (
  <Route key={from} path={from} element={<RedirectTo to={to} />} />
))

const renderTrialBanner = (banner: ReactNode) => (
  <ShellBanner id="trial" priority={10}>
    {banner}
  </ShellBanner>
)

const renderDemoBanner = (banner: ReactNode) => (
  <ShellBanner id="demo" priority={20}>
    {banner}
  </ShellBanner>
)

/**
 * Sign-up opened from the read-only public demo ("Start your free trial"): the
 * visitor leaves the shared demo session, and /signup then renders as for
 * anyone signed out.
 */
function LeaveDemoSession() {
  const { user, logout } = useAuth()
  const demo = isPublicDemo(user)
  useEffect(() => {
    if (demo) logout()
  }, [demo, logout])
  return null
}

function AppRoutes() {
  const location = useLocation()
  const { isAuthenticated, user, signInWithToken } = useAuth()
  // Enterprise SSO hand-off ("/?sso_code=…"): nothing redirects to /login until it settles.
  const ssoPending = useSsoHandoff(signInWithToken)
  if (ssoPending) return <RouteLoader />

  const path = location.pathname
  if (path === '/login') return isAuthenticated ? <Navigate to="/" replace /> : <Login />
  if (path === '/forgot-password') return <ForgotPassword />
  if (path === '/reset-password') return <ResetPassword />
  if (path === '/register')
    return (
      <Suspense fallback={<RouteLoader />}>
        <AcceptInvite />
      </Suspense>
    )
  // Self-serve trial sign-up. A signed-in visitor already has an organisation;
  // a public-demo visitor is signed out of the demo and stays here.
  if (path === '/signup')
    return isAuthenticated && !isPublicDemo(user) ? (
      <Navigate to="/" replace />
    ) : (
      <>
        <LeaveDemoSession />
        <Suspense fallback={<RouteLoader />}>
          <Signup />
        </Suspense>
      </>
    )
  if (path === '/signup/verify')
    return (
      <Suspense fallback={<RouteLoader />}>
        <SignupVerify />
      </Suspense>
    )

  // Token-gated public pages: no login, no shell.
  if (PUBLIC_PREFIXES.some((p) => path.startsWith(p))) {
    return (
      <Suspense fallback={<RouteLoader />}>
        <Routes>
          {PUBLIC_ROUTES.map((r) => (
            <Route key={r.path} path={r.path} element={elementFor(r)} />
          ))}
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
    )
  }

  if (!isAuthenticated) return <Navigate to="/login" replace />

  // Nexus staff (platform operators) get the platform console only — a
  // separate surface with no tenant shell and no tenant data.
  if (isConsoleOnly(user)) {
    return (
      <Suspense fallback={<RouteLoader />}>
        <Routes>
          {CONSOLE_ROUTES.map((r) => (
            <Route key={r.path} path={r.path} element={<RouteGuard>{elementFor(r)}</RouteGuard>} />
          ))}
          <Route path="*" element={<Navigate to="/console" replace />} />
        </Routes>
      </Suspense>
    )
  }

  return (
    <AppShell>
      {/* Free-trial banner (shell slot) and the read-only notice for expired trials. */}
      <TrialNotices slot={renderTrialBanner} />
      {/* The read-only public demo: banner and the "start your own trial" dialog. */}
      <DemoNotices slot={renderDemoBanner} />
      {/* First-run product tour; per-user, hidden forever once completed or skipped.
          Not over the setup checklist, which is itself the guided first run. */}
      {user && path !== '/setup' && <ProductTour userId={user.id ?? user.email} />}
      <Suspense fallback={<RouteLoader />}>
        <Routes>
          {APP_ROUTES.map((r) => (
            <Route key={r.path} path={r.path} element={<RouteGuard>{elementFor(r)}</RouteGuard>} />
          ))}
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
        <RouteTableProvider paths={SERVED_PATHS}>
          <AppRoutes />
        </RouteTableProvider>
        {/* Global feedback surface, mounted once: toasts (`ui/toast` → notify)
            plus the host behind useConfirm(). */}
        <AppToaster />
      </BrowserRouter>
    </ErrorBoundary>
  )
}
