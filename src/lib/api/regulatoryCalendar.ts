/** Regulatory calendar (api/regulatory-calendar): filing deadlines by region. */
import { request } from '../http/client'
import type { AppLocale, OrgMarket } from './orgSettings'

export type CalendarRegion = 'CN' | 'HK' | 'EU' | 'GLOBAL'

export interface RegulatoryCalendarItem {
  id: string
  region: CalendarRegion
  /** src/lib/frameworks.ts id (link target), or null for obligations without a module. */
  framework_id: string | null
  kind: 'mandatory' | 'voluntary'
  fiscal_year: number
  title: string
  detail: string
  /** YYYY-MM-DD, or null when set by annual notice (see due_note). */
  due_date: string | null
  due_note: string | null
  days_until: number | null
  status: 'upcoming' | 'due_soon' | 'overdue' | 'no_fixed_date'
  /** Matches an enabled framework or the org's listing venue. */
  highlighted: boolean
  source_url: string | null
}

export interface RegulatoryCalendarResponse {
  items: RegulatoryCalendarItem[]
  today: string
  timezone: string
  market: OrgMarket
  fiscal_year_end: string
  enabled_frameworks: string[]
  locale: AppLocale
}

export const regulatoryCalendar = {
  get: (params: { regions?: CalendarRegion[]; fy?: number } = {}) => {
    const q = new URLSearchParams()
    if (params.regions?.length) q.set('region', params.regions.join(','))
    if (params.fy) q.set('fy', String(params.fy))
    const qs = q.toString()
    return request<RegulatoryCalendarResponse>(`/regulatory-calendar${qs ? `?${qs}` : ''}`)
  },
}
