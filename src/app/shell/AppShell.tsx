import { Suspense, useState, useEffect, useCallback, useMemo, useRef, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { useLocation } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import Sidebar from './Sidebar'
import TopBar from './TopBar'
import PageTransition from './PageTransition'
import ErrorBoundary from '../ErrorBoundary'
import CommandPalette from './CommandPalette'
import { useCommandPalette, useTrackRecentNav } from './commands'
import { ShellBannerProvider, ShellBannerOutlet } from './ShellBanner'
import { useIsBelowLg } from '../../lib/breakpoints'
import { HubContext, MobileNavContext, PaletteCtx } from './shellContext'
import { FeatureAssistantPanel } from './assistantHost'
import HubTabs from '../hubs/HubTabs'
import { useHub } from '../hubs/useHub'
import {
  ASSISTANT_WIDTH,
  AssistantContext,
  type AssistantControls,
  type AssistantPanelComponent,
  type AssistantPrompt,
  type AssistantScope,
} from '../../lib/assistantSlot'
import { Skeleton } from '../../ui'
import { overlayVariants, sheetVariants } from '../../ui/motion'

const SIDEBAR_COLLAPSED_KEY = 'nexus_sidebar_collapsed'

/**
 * AppShell — canvas + inset panel.
 *
 *   ┌ canvas (--bg-app) ─────────────────────────────────────────────────────┐
 *   │ Sidebar │ ┌ panel (--bg-panel) ──────────────────────┬──────────────┐ │
 *   │         │ │ ShellBannerOutlet  (full-width banner)    │ assistant    │ │
 *   │         │ │ TopBar             (breadcrumb, spine, …) │ column       │ │
 *   │         │ │ HubTabs            (destination tab bar)  │ (380 px,     │ │
 *   │         │ │ main#main-content  (scrolls; max-w 1440)  │  when open)  │ │
 *   │         │ └───────────────────────────────────────────┴──────────────┘ │
 *   └────────────────────────────────────────────────────────────────────────┘
 *
 * Below lg the panel goes edge-to-edge, the sidebar moves into a drawer and
 * the assistant opens as a full-height sheet over the page.
 *
 * `banner` renders into the same slot as `<ShellBanner>` (see ShellBanner.tsx).
 * `assistantPanel` is the assistant slot (contract: lib/assistantSlot.ts); it
 * defaults to the assistant feature's panel when the build contains one.
 */
export default function AppShell({
  children,
  banner,
  assistantPanel = FeatureAssistantPanel,
}: {
  children: ReactNode
  banner?: ReactNode
  assistantPanel?: AssistantPanelComponent | null
}) {
  const { t } = useTranslation()
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === '1'
    } catch {
      return false
    }
  })
  const toggleCollapsed = useCallback(() => {
    setCollapsed((prev) => {
      const next = !prev
      try {
        localStorage.setItem(SIDEBAR_COLLAPSED_KEY, next ? '1' : '0')
      } catch {
        /* storage unavailable */
      }
      return next
    })
  }, [])
  const [mobileOpen, setMobileOpen] = useState(false)
  const [open, openPalette, closePalette] = useCommandPalette()
  const isBelowLg = useIsBelowLg()
  const location = useLocation()
  const hub = useHub()
  useTrackRecentNav()

  // Assistant slot: open state and the question handed over from the palette or a page.
  const AssistantPanel = assistantPanel
  const [assistantOpen, setAssistantOpen] = useState(false)
  const [prompt, setPrompt] = useState<AssistantPrompt | null>(null)
  const closeAssistant = useCallback(() => setAssistantOpen(false), [])
  const assistant = useMemo<AssistantControls>(
    () => ({
      available: !!AssistantPanel,
      open: !!AssistantPanel && assistantOpen,
      toggle: () => setAssistantOpen((o) => !o),
      close: closeAssistant,
      ask: (text: string, scope: AssistantScope = 'page') => {
        setPrompt((p) => ({ text, scope, nonce: (p?.nonce ?? 0) + 1 }))
        setAssistantOpen(true)
      },
    }),
    [AssistantPanel, assistantOpen, closeAssistant],
  )

  // Close the drawer on any route change so tapping a nav link feels natural.
  useEffect(() => {
    setMobileOpen(false)
  }, [location.pathname])

  // If the viewport grows back to desktop, force-close the drawer so it
  // doesn't leave a stale overlay sitting around.
  useEffect(() => {
    if (!isBelowLg) setMobileOpen(false)
  }, [isBelowLg])

  // Body scroll lock while the drawer is open — prevents the page from
  // ghost-scrolling behind the overlay on iOS Safari.
  useEffect(() => {
    if (!mobileOpen) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
    }
  }, [mobileOpen])

  // ESC closes the drawer.
  useEffect(() => {
    if (!mobileOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [mobileOpen])

  return (
    <PaletteCtx.Provider value={openPalette}>
      <MobileNavContext.Provider value={{ isMobile: isBelowLg, open: mobileOpen, setOpen: setMobileOpen }}>
        <HubContext.Provider value={hub}>
          <AssistantContext.Provider value={assistant}>
            <ShellBannerProvider>
              {/* WCAG 2.4.1 — bypass blocks. Visible only when focused via keyboard. */}
              <a
                href="#main-content"
                className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[100] focus:rounded-[var(--radius-md)] focus:bg-[var(--btn-primary-bg)] focus:px-3 focus:py-2 focus:text-small focus:font-medium focus:text-[var(--btn-primary-fg)] focus:shadow-[var(--shadow-raised)]"
              >
                {t('shell.skipToContent')}
              </a>
              <div className="flex h-[100dvh] overflow-hidden bg-[var(--bg-app)]">
                {/* Desktop sidebar — sits on the canvas at lg+. */}
                {!isBelowLg && <Sidebar collapsed={collapsed} onToggle={toggleCollapsed} />}

                {/* Mobile drawer — overlay sidebar at < lg. */}
                <MobileDrawer open={mobileOpen} onClose={() => setMobileOpen(false)} />

                {/* The panel — the one inset work surface: the page column and, when open, the assistant column. */}
                <div
                  className="nx-shell-panel relative flex min-w-0 flex-1 overflow-hidden bg-[var(--bg-panel)]
                    lg:my-2 lg:mr-2 lg:rounded-[var(--radius-panel)] lg:shadow-[var(--shadow-panel)]"
                >
                  <div className="relative flex min-w-0 flex-1 flex-col overflow-hidden">
                    <ShellBannerOutlet extra={banner} />
                    <TopBar />
                    <HubTabs />
                    <main
                      id="main-content"
                      tabIndex={-1}
                      className="relative flex-1 overflow-y-auto overscroll-contain focus:outline-none"
                    >
                      <div className="mx-auto w-full max-w-[1440px] px-4 pb-16 pt-6 sm:px-6 lg:px-10 lg:pt-8">
                        {/* Route-level boundary: a page crash keeps the sidebar and top
                            bar; navigating elsewhere (resetKey) recovers automatically. */}
                        <ErrorBoundary variant="route" resetKey={location.pathname}>
                          <PageTransition>{children}</PageTransition>
                        </ErrorBoundary>
                      </div>
                    </main>
                  </div>

                  {/* Assistant slot — a column that pushes the page on lg+, a sheet over it below. */}
                  {AssistantPanel && assistant.open && (
                    <aside
                      aria-label={t('shell.topbar.assistant')}
                      data-shell-region="assistant"
                      style={isBelowLg ? undefined : { width: ASSISTANT_WIDTH }}
                      className={
                        isBelowLg
                          ? 'fixed inset-0 z-[60] flex flex-col bg-[var(--bg-panel)]'
                          : 'flex flex-shrink-0 flex-col border-l border-[var(--border-subtle)]'
                      }
                    >
                      <ErrorBoundary variant="route" resetKey="assistant">
                        <Suspense fallback={<AssistantLoading />}>
                          <AssistantPanel prompt={prompt} onClose={closeAssistant} />
                        </Suspense>
                      </ErrorBoundary>
                    </aside>
                  )}
                </div>
                <CommandPalette open={open} onClose={closePalette} />
              </div>
            </ShellBannerProvider>
          </AssistantContext.Provider>
        </HubContext.Provider>
      </MobileNavContext.Provider>
    </PaletteCtx.Provider>
  )
}

function AssistantLoading() {
  return (
    <div aria-busy="true" className="space-y-3 p-5">
      <Skeleton height={16} width="40%" />
      <Skeleton height={12} width="85%" />
      <Skeleton height={12} width="70%" />
    </div>
  )
}

/**
 * MobileDrawer — slides the same `<Sidebar>` in from the left as an overlay
 * on viewports below lg. Backdrop dims the rest of the page; click backdrop,
 * tap any nav link, or hit ESC to close. Focus is trapped while open so
 * tabbing through the drawer doesn't leak to the page underneath.
 */
function MobileDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation()
  const drawerRef = useRef<HTMLDivElement | null>(null)
  const lastFocusRef = useRef<HTMLElement | null>(null)

  // Save the originating focus + focus the first focusable in the drawer on open.
  useEffect(() => {
    if (!open) return
    lastFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    requestAnimationFrame(() => {
      const node = drawerRef.current
      if (!node) return
      const first = node.querySelector<HTMLElement>(
        'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"]), input, select, textarea',
      )
      first?.focus()
    })
    return () => {
      // Return focus to the trigger when closing — usually the hamburger.
      lastFocusRef.current?.focus()
    }
  }, [open])

  // Simple focus trap: cycle Tab/Shift+Tab inside the drawer.
  const onKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key !== 'Tab') return
    const node = drawerRef.current
    if (!node) return
    const focusables = Array.from(
      node.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"]), input, select, textarea',
      ),
    ).filter((el) => !el.hasAttribute('disabled'))
    if (focusables.length === 0) return
    const first = focusables[0]
    const last = focusables[focusables.length - 1]
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault()
      last.focus()
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault()
      first.focus()
    }
  }, [])

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            key="backdrop"
            variants={overlayVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            onClick={onClose}
            className="fixed inset-0 z-40 lg:hidden"
            style={{ background: 'var(--bg-overlay)' }}
            aria-hidden="true"
          />
          <motion.div
            key="drawer"
            id="mobile-nav-drawer"
            ref={drawerRef}
            role="dialog"
            aria-modal="true"
            aria-label={t('shell.navMenu')}
            variants={sheetVariants('left')}
            initial="hidden"
            animate="visible"
            exit="exit"
            onKeyDown={onKeyDown}
            className="fixed bottom-0 left-0 top-0 z-50 w-[288px] max-w-[85vw] bg-[var(--bg-app)] shadow-[var(--shadow-overlay)] lg:hidden [&>aside]:w-full"
          >
            {/* Reuse the existing Sidebar component — same nav, same RBAC, same
                badges. Force the expanded variant since the drawer always has
                width to spare. */}
            <Sidebar collapsed={false} onToggle={onClose} />
          </motion.div>
        </>
      )}
    </AnimatePresence>
  )
}
