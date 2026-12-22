import { useState, useEffect, useCallback, useRef, type ReactNode } from 'react'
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
import { MobileNavContext, PaletteCtx } from './shellContext'
import { overlayVariants, sheetVariants } from '../../ui/motion'

const SIDEBAR_COLLAPSED_KEY = 'nexus_sidebar_collapsed'

/**
 * AppShell — canvas + inset panel.
 *
 *   ┌ canvas (--bg-app) ───────────────────────────────────────────┐
 *   │ Sidebar │ ┌ panel (--bg-panel, radius-panel, shadow-panel) ┐ │
 *   │         │ │ ShellBannerOutlet  (full-width banner slot)     │ │
 *   │         │ │ TopBar             (sticky, translucent)        │ │
 *   │         │ │ main#main-content  (scrolls; max-w 1440 page)   │ │
 *   │         │ └─────────────────────────────────────────────────┘ │
 *   └──────────────────────────────────────────────────────────────┘
 *
 * Below lg the panel goes edge-to-edge and the sidebar moves into a drawer.
 * `banner` renders into the same slot as `<ShellBanner>` (see ShellBanner.tsx).
 */
export default function AppShell({ children, banner }: { children: ReactNode; banner?: ReactNode }) {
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
  useTrackRecentNav()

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

            {/* The panel — the one inset work surface. */}
            <div
              className="nx-shell-panel relative flex min-w-0 flex-1 flex-col overflow-hidden bg-[var(--bg-panel)]
                lg:my-2 lg:mr-2 lg:rounded-[var(--radius-panel)] lg:shadow-[var(--shadow-panel)]"
            >
              <ShellBannerOutlet extra={banner} />
              <TopBar />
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
            <CommandPalette open={open} onClose={closePalette} />
          </div>
        </ShellBannerProvider>
      </MobileNavContext.Provider>
    </PaletteCtx.Provider>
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
            className="fixed bottom-0 left-0 top-0 z-50 w-[288px] max-w-[85vw] bg-[var(--bg-app)] shadow-[var(--shadow-overlay)] lg:hidden"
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
