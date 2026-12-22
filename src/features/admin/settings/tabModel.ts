import { Bell, BookMarked, Building2, Globe2, Languages, ShieldCheck, Sparkles, type LucideIcon } from 'lucide-react'

export const SETTINGS_TABS = [
  'organisation',
  'market',
  'frameworks',
  'ai',
  'notifications',
  'security',
  'language',
] as const
export type SettingsTab = (typeof SETTINGS_TABS)[number]

/** Workspace tabs change the organisation for everyone; personal tabs belong to the signed-in user. */
export const GROUPS: Array<{ id: 'workspace' | 'personal'; tabs: SettingsTab[] }> = [
  { id: 'workspace', tabs: ['organisation', 'market', 'frameworks', 'ai'] },
  { id: 'personal', tabs: ['notifications', 'security', 'language'] },
]

export const TAB_ICON: Record<SettingsTab, LucideIcon> = {
  organisation: Building2,
  market: Globe2,
  frameworks: BookMarked,
  notifications: Bell,
  ai: Sparkles,
  security: ShieldCheck,
  language: Languages,
}

export function isSettingsTab(v: string | null): v is SettingsTab {
  return !!v && (SETTINGS_TABS as readonly string[]).includes(v)
}
