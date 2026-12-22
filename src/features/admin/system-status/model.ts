import { Bug, Globe2, HardDrive, KeyRound, Mail, MessageSquare, Sparkles, Users, type LucideIcon } from 'lucide-react'
import type { DataRegion, HealthResponse } from '../../../lib/api/system'

/** Above this the database is reachable but slow — a warning, not a failure. */
export const SLOW_DB_MS = 250

export type ServiceKey = 'email' | 'storage' | 'sso' | 'ai' | 'realtime' | 'sentry' | 'sms'
export type RegionKey = 'eu' | 'apac' | 'cn'

export interface ServiceRow {
  key: ServiceKey | RegionKey
  icon: LucideIcon
  configured: boolean
  /** Provider id shown as a label (`systemStatus.providers.<id>`), when configured. */
  provider: string | null
}

export const SERVICE_ICON: Record<ServiceKey, LucideIcon> = {
  email: Mail,
  storage: HardDrive,
  sso: KeyRound,
  ai: Sparkles,
  realtime: Users,
  sentry: Bug,
  sms: MessageSquare,
}

/** Application services, in the order an administrator cares about them. */
export function services(h: HealthResponse): ServiceRow[] {
  const i = h.integrations
  const row = (key: ServiceKey, configured: boolean, provider: string | null): ServiceRow => ({
    key,
    icon: SERVICE_ICON[key],
    configured,
    provider: configured ? provider : null,
  })
  return [
    row('email', i.email.configured, i.email.provider),
    row('storage', i.storage.configured, i.storage.provider),
    row('sso', i.sso.configured, i.sso.provider),
    row('ai', i.ai.configured, i.ai.provider),
    row('realtime', i.realtime.configured, i.realtime.provider),
    row('sentry', i.sentry.configured, i.sentry.configured ? 'sentry' : null),
    row('sms', i.sms.configured, null),
  ]
}

/** Additional data-residency regions (the primary region always exists). */
export function regions(h: HealthResponse): ServiceRow[] {
  const i = h.integrations
  return [
    { key: 'eu', icon: Globe2, configured: i.euRegion.configured, provider: null },
    { key: 'apac', icon: Globe2, configured: i.apacRegion.configured, provider: null },
    { key: 'cn', icon: Globe2, configured: i.cnRegion.configured, provider: null },
  ]
}

export type Overall = 'ok' | 'slow' | 'down'

export function overall(h: HealthResponse): Overall {
  if (!h.ok || !h.db.ok) return 'down'
  return typeof h.db.latencyMs === 'number' && h.db.latencyMs > SLOW_DB_MS ? 'slow' : 'ok'
}

export const isRegion = (v: string): v is DataRegion => v === 'us' || v === 'eu' || v === 'apac' || v === 'cn'
