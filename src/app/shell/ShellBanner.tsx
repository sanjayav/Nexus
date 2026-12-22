import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { bannerVariants } from '../../ui/motion'

/**
 * ShellBanner — the full-width slot at the top of the main panel, above the
 * top bar. Features render a banner here without touching the shell:
 *
 *   import { ShellBanner } from '../../app/shell/ShellBanner'
 *   import { Banner } from '../../ui'
 *
 *   <ShellBanner id="trial" priority={10}>
 *     <Banner variant="shell" tone="brand" title={t('trial.banner.title', { days })}
 *       action={<Button size="xs" variant="secondary" onClick={…}>{t('trial.banner.cta')}</Button>} />
 *   </ShellBanner>
 *
 * `<ShellBanner>` renders nothing where it is mounted; its children appear in
 * the slot for as long as it stays mounted (unmount it to remove the banner).
 * Several banners stack by `priority` (higher first). The slot animates height
 * so content below slides rather than jumps.
 *
 * The AppShell `banner` prop feeds the same slot (for app-level banners).
 */

interface Entry {
  id: string
  priority: number
  node: ReactNode
}

interface ShellBannerApi {
  set: (entry: Entry) => void
  remove: (id: string) => void
}

const ShellBannerCtx = createContext<ShellBannerApi | null>(null)
const ShellBannerEntries = createContext<Entry[]>([])

export function ShellBannerProvider({ children }: { children: ReactNode }) {
  const [entries, setEntries] = useState<Entry[]>([])

  const set = useCallback((entry: Entry) => {
    setEntries((prev) => {
      const rest = prev.filter((e) => e.id !== entry.id)
      return [...rest, entry].sort((a, b) => b.priority - a.priority)
    })
  }, [])
  const remove = useCallback((id: string) => {
    setEntries((prev) => prev.filter((e) => e.id !== id))
  }, [])
  const api = useMemo(() => ({ set, remove }), [set, remove])

  return (
    <ShellBannerCtx.Provider value={api}>
      <ShellBannerEntries.Provider value={entries}>{children}</ShellBannerEntries.Provider>
    </ShellBannerCtx.Provider>
  )
}

/** Publish `children` into the shell banner slot while mounted. */
export function ShellBanner({ id, priority = 0, children }: { id: string; priority?: number; children: ReactNode }) {
  const api = useContext(ShellBannerCtx)
  useEffect(() => {
    if (!api) return
    api.set({ id, priority, node: children })
  }, [api, id, priority, children])
  useEffect(() => {
    if (!api) return
    return () => api.remove(id)
  }, [api, id])
  return null
}

/** The slot itself — rendered once by AppShell. `extra` is AppShell's `banner` prop. */
export function ShellBannerOutlet({ extra }: { extra?: ReactNode }) {
  const entries = useContext(ShellBannerEntries)
  const all: Entry[] = extra ? [{ id: '__shell', priority: Number.MAX_SAFE_INTEGER, node: extra }, ...entries] : entries
  return (
    <div data-shell-banner-slot className="flex-shrink-0">
      <AnimatePresence initial={false}>
        {all.map((e) => (
          <motion.div
            key={e.id}
            variants={bannerVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            style={{ overflow: 'hidden' }}
          >
            {e.node}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  )
}
