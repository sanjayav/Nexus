import React, { Suspense, lazy } from 'react'
import ReactDOM from 'react-dom/client'
import { MotionConfig } from 'framer-motion'
import { QueryClientProvider } from '@tanstack/react-query'
import App from './app/App'
import './index.css'
import { AuthProvider } from './lib/session'
import { ThemeProvider } from './ui/theme'
import { FrameworkProvider } from './lib/FrameworkProvider'
import { DensityProvider } from './lib/density'
import { queryClient } from './lib/queries'
import { initSentry } from './lib/sentry'
import { defaultTransition } from './ui/motion'
import { initI18n } from './i18n'

// Development only, and opt-in (VITE_QUERY_DEVTOOLS=1 in .env.development.local):
// the React Query devtools are a separate chunk a production build never
// references. Off by default so their floating launcher never sits over the
// sidebar footer in local runs and screenshots.
const QueryDevtools =
  import.meta.env.DEV && import.meta.env.VITE_QUERY_DEVTOOLS === '1'
    ? lazy(() => import('@tanstack/react-query-devtools').then((m) => ({ default: m.ReactQueryDevtools })))
    : null

// No-op when VITE_SENTRY_DSN is unset — safe to call unconditionally.
initSentry()

// Load the active language's dictionary before the first render (no flash of keys).
void initI18n().then(() => {
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      {/* One motion rhythm app-wide; framer animations honour the OS
          reduced-motion setting (the CSS guard only covers CSS). */}
      <MotionConfig reducedMotion="user" transition={defaultTransition}>
        <QueryClientProvider client={queryClient}>
          <ThemeProvider>
            <DensityProvider>
              <AuthProvider>
                <FrameworkProvider>
                  <App />
                </FrameworkProvider>
              </AuthProvider>
            </DensityProvider>
          </ThemeProvider>
          {QueryDevtools && (
            <Suspense fallback={null}>
              <QueryDevtools initialIsOpen={false} buttonPosition="bottom-right" />
            </Suspense>
          )}
        </QueryClientProvider>
      </MotionConfig>
    </React.StrictMode>,
  )
})
