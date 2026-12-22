import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import {
  Search,
  LayoutDashboard,
  Inbox,
  CheckSquare,
  Shield,
  Network,
  FileText,
  BookMarked,
  BarChart3,
  AlertTriangle,
  Calculator as CalcIcon,
  BookOpen,
  Atom,
  Sparkles,
  Calendar,
  Scale,
  UserCog,
  Users,
  ShieldCheck,
  Settings,
  LogOut,
  Moon,
  Plus,
  Library,
  Leaf,
} from 'lucide-react'
import type { PlatformRole } from '../../lib/rbac'

/**
 * The command palette's catalogue, its recent-navigation memory and the two
 * hooks AppShell mounts. CommandPalette.tsx renders; this module holds state.
 */
export interface Command {
  id: string
  label: string
  hint?: string
  icon: typeof Search
  group: 'Go to' | 'Actions' | 'Frameworks' | 'Recent' | 'System'
  roles?: PlatformRole[]
  run: (ctx: { navigate: (p: string) => void; toggleTheme: () => void; logout: () => void }) => void
  keywords?: string
  kbd?: string
}

export const COMMANDS: Command[] = [
  // Navigation
  { id: 'nav-dash', label: 'Overview', icon: LayoutDashboard, group: 'Go to', run: (c) => c.navigate('/') },
  {
    id: 'nav-tasks',
    label: 'My tasks',
    icon: Inbox,
    group: 'Go to',
    roles: ['data_contributor', 'plant_manager', 'narrative_owner', 'platform_admin'],
    run: (c) => c.navigate('/my-tasks'),
  },
  {
    id: 'nav-review',
    label: 'Review queue',
    icon: CheckSquare,
    group: 'Go to',
    roles: ['subsidiary_lead', 'plant_manager', 'platform_admin'],
    run: (c) => c.navigate('/workflow/review'),
  },
  {
    id: 'nav-approval',
    label: 'Approval queue',
    icon: Shield,
    group: 'Go to',
    roles: ['group_sustainability_officer', 'platform_admin'],
    run: (c) => c.navigate('/workflow/approval'),
  },
  {
    id: 'nav-rollup',
    label: 'Group rollup',
    icon: Network,
    group: 'Go to',
    roles: ['platform_admin', 'group_sustainability_officer', 'subsidiary_lead', 'auditor'],
    run: (c) => c.navigate('/aggregator'),
  },
  { id: 'nav-reports', label: 'Publish centre', icon: FileText, group: 'Go to', run: (c) => c.navigate('/reports') },
  { id: 'nav-gri', label: 'GRI index', icon: BookMarked, group: 'Go to', run: (c) => c.navigate('/reports/library') },
  { id: 'nav-analytics', label: 'Analytics', icon: BarChart3, group: 'Go to', run: (c) => c.navigate('/analytics') },
  {
    id: 'nav-anomalies',
    label: 'Anomalies',
    icon: AlertTriangle,
    group: 'Go to',
    run: (c) => c.navigate('/data/anomalies'),
  },
  {
    id: 'nav-standard',
    label: 'Data standard',
    icon: BookOpen,
    group: 'Go to',
    run: (c) => c.navigate('/admin/data-standard'),
  },
  { id: 'nav-calc', label: 'Calculators', icon: CalcIcon, group: 'Go to', run: (c) => c.navigate('/calculators') },
  {
    id: 'nav-scope3',
    label: 'Scope 3 calculators',
    icon: CalcIcon,
    group: 'Go to',
    run: (c) => c.navigate('/calculators/scope3'),
  },
  {
    id: 'nav-ef',
    label: 'EF library',
    icon: Library,
    group: 'Go to',
    roles: ['platform_admin', 'group_sustainability_officer'],
    run: (c) => c.navigate('/data/ef-library'),
  },
  {
    id: 'nav-gwp',
    label: 'GWP values',
    icon: Atom,
    group: 'Go to',
    roles: ['platform_admin', 'group_sustainability_officer'],
    run: (c) => c.navigate('/admin/gwp'),
  },
  {
    id: 'nav-setup',
    label: 'Setup checklist',
    icon: Sparkles,
    group: 'Go to',
    roles: ['platform_admin'],
    run: (c) => c.navigate('/setup'),
    keywords: 'checklist onboarding setup 组织开通 设置 清单',
  },
  {
    id: 'nav-periods',
    label: 'Reporting cycles',
    icon: Calendar,
    group: 'Go to',
    roles: ['platform_admin', 'group_sustainability_officer'],
    run: (c) => c.navigate('/admin/periods'),
  },
  {
    id: 'nav-mat',
    label: 'Materiality',
    icon: Scale,
    group: 'Go to',
    roles: ['platform_admin', 'group_sustainability_officer', 'subsidiary_lead', 'narrative_owner'],
    run: (c) => c.navigate('/admin/materiality'),
  },
  {
    id: 'nav-assign',
    label: 'Assignments',
    icon: UserCog,
    group: 'Go to',
    roles: ['platform_admin', 'group_sustainability_officer', 'subsidiary_lead'],
    run: (c) => c.navigate('/admin/assignments'),
  },
  {
    id: 'nav-users',
    label: 'Users & roles',
    icon: Users,
    group: 'Go to',
    roles: ['platform_admin'],
    run: (c) => c.navigate('/admin/users'),
  },
  {
    id: 'nav-audit',
    label: 'Audit trail',
    icon: ShieldCheck,
    group: 'Go to',
    roles: ['platform_admin', 'group_sustainability_officer', 'auditor'],
    run: (c) => c.navigate('/admin/audit'),
  },
  {
    id: 'nav-green',
    label: 'Green power & credits',
    icon: Leaf,
    group: 'Go to',
    roles: ['platform_admin', 'group_sustainability_officer', 'subsidiary_lead', 'plant_manager'],
    run: (c) => c.navigate('/data/green-ledger'),
    keywords: 'renewable certificates gec i-rec ccer carbon credits 绿证 绿电 碳信用',
  },
  {
    id: 'nav-connectors',
    label: 'Connectors',
    icon: Network,
    group: 'Go to',
    roles: ['platform_admin', 'group_sustainability_officer'],
    run: (c) => c.navigate('/data/connectors'),
  },
  { id: 'nav-inbox', label: 'Inbox', icon: Inbox, group: 'Go to', run: (c) => c.navigate('/inbox') },
  {
    id: 'nav-scim',
    label: 'SCIM tokens',
    icon: Shield,
    group: 'Go to',
    roles: ['platform_admin'],
    run: (c) => c.navigate('/admin/scim'),
    keywords: 'identity provisioning',
  },
  {
    id: 'nav-apikeys',
    label: 'API keys',
    icon: Shield,
    group: 'Go to',
    roles: ['platform_admin'],
    run: (c) => c.navigate('/admin/api-keys'),
  },
  {
    id: 'nav-system',
    label: 'System status',
    icon: ShieldCheck,
    group: 'Go to',
    roles: ['platform_admin'],
    run: (c) => c.navigate('/admin/system-status'),
  },
  {
    id: 'nav-settings',
    label: 'Settings',
    icon: Settings,
    group: 'Go to',
    roles: ['platform_admin'],
    run: (c) => c.navigate('/settings'),
  },

  // Actions
  {
    id: 'act-new-assign',
    label: 'New assignment',
    icon: Plus,
    group: 'Actions',
    roles: ['platform_admin', 'group_sustainability_officer', 'subsidiary_lead'],
    run: (c) => c.navigate('/admin/assignments?new=1'),
  },
  {
    id: 'act-bulk-assign',
    label: 'Bulk assign',
    icon: UserCog,
    group: 'Actions',
    roles: ['platform_admin', 'group_sustainability_officer', 'subsidiary_lead'],
    run: (c) => c.navigate('/admin/assignments?bulk=1'),
  },
  {
    id: 'act-run-setup',
    label: 'Run setup',
    icon: Sparkles,
    group: 'Actions',
    roles: ['platform_admin'],
    run: (c) => c.navigate('/setup'),
  },
  {
    id: 'act-publish',
    label: 'Publish report',
    icon: FileText,
    group: 'Actions',
    roles: ['platform_admin', 'group_sustainability_officer'],
    run: (c) => c.navigate('/reports'),
  },
  {
    id: 'act-new-apikey',
    label: 'Generate API key',
    icon: Plus,
    group: 'Actions',
    roles: ['platform_admin'],
    run: (c) => c.navigate('/admin/api-keys?new=1'),
  },
  {
    id: 'act-export',
    label: 'Download data export',
    icon: FileText,
    group: 'Actions',
    roles: ['platform_admin', 'group_sustainability_officer', 'auditor'],
    run: (c) => c.navigate('/reports?export=1'),
  },
  {
    id: 'act-toggle-mfa',
    label: 'Toggle MFA',
    icon: Shield,
    group: 'Actions',
    run: (c) => c.navigate('/settings?mfa=1'),
  },

  // System
  {
    id: 'sys-theme',
    label: 'Toggle theme',
    hint: 'Light / dark',
    icon: Moon,
    group: 'System',
    run: (c) => c.toggleTheme(),
  },
  { id: 'sys-logout', label: 'Sign out', icon: LogOut, group: 'System', run: (c) => c.logout() },
]

/** i18n keys for the command groups (the `group` value stays English as an id). */
export const GROUP_KEYS: Record<Command['group'], string> = {
  'Go to': 'shell.palette.groups.goTo',
  Actions: 'shell.palette.groups.actions',
  Frameworks: 'shell.palette.groups.frameworks',
  Recent: 'shell.palette.groups.recent',
  System: 'shell.palette.groups.system',
}

// ── Recent navigation persistence ─────────────────────────────
export interface RecentEntry {
  path: string
  label: string
  timestamp: number
}
const RECENT_KEY = 'aeiforo_recent_nav'
const RECENT_MAX = 5

export function readRecent(): RecentEntry[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter(
        (e): e is RecentEntry =>
          e && typeof e.path === 'string' && typeof e.label === 'string' && typeof e.timestamp === 'number',
      )
      .slice(0, RECENT_MAX)
  } catch {
    return []
  }
}

function writeRecent(entries: RecentEntry[]) {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(entries.slice(0, RECENT_MAX)))
  } catch {
    /* ignore */
  }
}

/** Push the current location into the recent-nav stack. Mounted once in AppShell. */
export function useTrackRecentNav() {
  const location = useLocation()
  useEffect(() => {
    if (typeof window === 'undefined') return
    const path = location.pathname
    if (path === '/login' || path === '/' || path.startsWith('/verify/') || path.startsWith('/assure/')) return
    // Look up a friendly label from the command catalog if available.
    const match = COMMANDS.find((c) => {
      // Match by reading the run fn's target path — best-effort, falls back to path.
      const fn = c.run.toString()
      return c.group === 'Go to' && (fn.includes(`'${path}'`) || fn.includes(`"${path}"`))
    })
    const label = match?.label ?? path.replace(/^\//, '').replace(/\//g, ' › ')
    const now = Date.now()
    const existing = readRecent().filter((r) => r.path !== path)
    writeRecent([{ path, label, timestamp: now }, ...existing])
  }, [location.pathname])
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
