import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import {
  FileText,
  KeyRound,
  ListChecks,
  LogOut,
  Plus,
  ShieldCheck,
  SunMoon,
  UserCog,
  type LucideIcon,
} from 'lucide-react'
import { canAccessRoute, hasPermission, type Permission } from '../../../shared/access'
import { routeTitleFor, visibleDestinations, visibleFuture, visibleSettings, type DestinationKey } from './navigation'

/**
 * The command palette's catalogue, its recent-navigation memory and the two
 * hooks AppShell mounts. CommandPalette.tsx renders; this module holds state.
 *
 * "Go to" is not a second list: it is the navigation (navigation.ts) for the
 * session's permissions, so the palette and the sidebar can never disagree.
 * Actions are deep links, each shown only when the route guard opens it.
 */
export type CommandGroup = 'ask' | 'recent' | 'goTo' | 'frameworks' | 'actions' | 'system'

/** Groups in display order, with their i18n keys. */
export const GROUPS: ReadonlyArray<{ id: CommandGroup; label: string }> = [
  { id: 'recent', label: 'shell.palette.groups.recent' },
  { id: 'goTo', label: 'shell.palette.groups.goTo' },
  { id: 'frameworks', label: 'shell.palette.groups.frameworks' },
  { id: 'actions', label: 'shell.palette.groups.actions' },
  { id: 'system', label: 'shell.palette.groups.system' },
  { id: 'ask', label: 'shell.palette.groups.ask' },
]

export interface CommandContext {
  navigate: (to: string, hub?: DestinationKey) => void
  toggleTheme: () => void
  logout: () => void
}

export interface Command {
  id: string
  /** i18n key, or literal text when `literal` is set (framework names, the typed question). */
  label: string
  literal?: boolean
  /** Second column, quiet: i18n key unless `literal`. */
  hint?: string
  icon: LucideIcon
  group: CommandGroup
  /** Extra text the search matches (codes, paths, synonyms in both languages). */
  keywords?: string
  run: (ctx: CommandContext) => void
}

type Perms = readonly string[]

/** One "Go to" command per page the session's navigation holds (a page in two hubs is listed once). */
export function navigationCommands(perms: Perms): Command[] {
  const extra = [visibleSettings(perms), visibleFuture(perms)].flatMap((d) => d ?? [])
  const seen = new Set<string>()
  const out: Command[] = []
  for (const d of [...visibleDestinations(perms), ...extra]) {
    for (const tab of d.tabs) {
      for (const l of tab.links.length ? tab.links : [tab]) {
        if (seen.has(l.path)) continue
        seen.add(l.path)
        out.push({
          id: `nav:${l.path}`,
          label: l.label,
          hint: d.label,
          icon: d.icon,
          group: 'goTo',
          keywords: l.path,
          run: (c) => c.navigate(l.path, d.key),
        })
      }
    }
  }
  return out
}

interface ActionDef {
  id: string
  icon: LucideIcon
  to: string
  /** At least one of these, on top of the route's own permission. */
  anyOf?: readonly Permission[]
  keywords?: string
}

const ACTIONS: readonly ActionDef[] = [
  { id: 'act-new-assign', icon: Plus, to: '/admin/assignments?new=1' },
  { id: 'act-bulk-assign', icon: UserCog, to: '/admin/assignments?action=bulk-assign' },
  { id: 'act-run-setup', icon: ListChecks, to: '/setup', keywords: 'checklist onboarding 组织开通 清单' },
  { id: 'act-publish', icon: FileText, to: '/reports', anyOf: ['reports.publish'] },
  { id: 'act-new-apikey', icon: KeyRound, to: '/admin/api-keys?new=1' },
  { id: 'act-export', icon: FileText, to: '/reports?export=1', anyOf: ['reports.publish', 'audit.view'] },
  { id: 'act-toggle-mfa', icon: ShieldCheck, to: '/settings?mfa=1', keywords: 'mfa 2fa 两步验证' },
]

/** Deep-link actions the session may run. Labels: `shell.palette.cmd.<id>`. */
export function actionCommands(perms: Perms): Command[] {
  return ACTIONS.filter(
    (a) => canAccessRoute(perms, a.to.split('?')[0]) && (!a.anyOf || a.anyOf.some((p) => hasPermission(perms, p))),
  ).map((a) => ({
    id: a.id,
    label: `shell.palette.cmd.${a.id}`,
    icon: a.icon,
    group: 'actions',
    keywords: a.keywords,
    run: (c) => c.navigate(a.to),
  }))
}

export const SYSTEM_COMMANDS: readonly Command[] = [
  {
    id: 'sys-theme',
    label: 'shell.palette.cmd.sys-theme',
    hint: 'shell.palette.hint.sys-theme',
    icon: SunMoon,
    group: 'system',
    run: (c) => c.toggleTheme(),
  },
  { id: 'sys-logout', label: 'shell.palette.cmd.sys-logout', icon: LogOut, group: 'system', run: (c) => c.logout() },
]

// ── Recent navigation persistence ─────────────────────────────
export interface RecentEntry {
  path: string
  /** i18n key of the page's name (navigation.ts), or the bare path for a page outside the navigation. */
  label: string
  timestamp: number
}
const RECENT_KEY = 'aeiforo_recent_nav'
const RECENT_MAX = 5

export function readRecent(): RecentEntry[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter((e): e is RecentEntry => {
        const r = e as Partial<RecentEntry> | null
        return !!r && typeof r.path === 'string' && typeof r.label === 'string' && typeof r.timestamp === 'number'
      })
      .slice(0, RECENT_MAX)
  } catch {
    return []
  }
}

function writeRecent(entries: RecentEntry[]) {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(entries.slice(0, RECENT_MAX)))
  } catch {
    /* storage unavailable */
  }
}

/** Push the current location into the recent-nav stack. Mounted once in AppShell. */
export function useTrackRecentNav() {
  const { pathname } = useLocation()
  useEffect(() => {
    if (pathname === '/') return
    const label = routeTitleFor(pathname)?.title ?? pathname.replace(/^\//, '').replace(/\//g, ' › ')
    writeRecent([{ path: pathname, label, timestamp: Date.now() }, ...readRecent().filter((r) => r.path !== pathname)])
  }, [pathname])
}

/** Hook that opens the command palette on Cmd/Ctrl+K globally. */
export function useCommandPalette(): [boolean, () => void, () => void] {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setOpen((o) => !o)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  return [open, () => setOpen(true), () => setOpen(false)]
}
