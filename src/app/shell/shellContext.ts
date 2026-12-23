import { createContext, useContext } from 'react'
import type { DestinationKey, HubMatch } from './navigation'

/** Opens the command palette from any descendant of AppShell (the top bar's "Search or ask" field uses it). */
export const PaletteCtx = createContext<() => void>(() => {})
export const useOpenPalette = () => useContext(PaletteCtx)

/**
 * Mobile drawer state — TopBar's hamburger toggles it; the drawer's nav links
 * close it on navigation. Kept apart from the desktop `collapsed` state so the
 * two never bleed into each other.
 */
export interface MobileNavCtx {
  /** True on < 1024px viewports (the tier where the sidebar lives in a drawer). */
  isMobile: boolean
  /** Drawer visibility. Always false on desktop. */
  open: boolean
  setOpen: (next: boolean) => void
}
export const MobileNavContext = createContext<MobileNavCtx>({ isMobile: false, open: false, setOpen: () => {} })
export const useMobileNav = () => useContext(MobileNavContext)

/** The hub the current URL belongs to for this session (app/hubs/useHub), shared by sidebar, top bar and tab bar. */
export const HubContext = createContext<HubMatch | null>(null)
export const useCurrentHub = () => useContext(HubContext)

/** Router state a navigation link carries so a page that sits in two hubs opens in the one it was reached from. */
export interface HubLinkState {
  hub: DestinationKey
}
