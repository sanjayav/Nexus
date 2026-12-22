import { z } from 'zod'
import { defineRoute } from '../server/http/route.js'
import { q } from '../server/http/validate.js'
import { loadOrgSettings, resolveRequestLocale, effectiveSettings } from '../server/tenancy/orgSettings.js'
import { buildCalendar, todayIn, type CalendarRegion } from '../server/reports/regulatoryCalendar.js'
import { enabledFrameworkIds } from '../server/reports/repo.js'

/**
 * GET /api/regulatory-calendar[?region=CN,HK][&fy=2026]
 *
 * Any authenticated member (JWT or API key). Region-keyed regulatory
 * deadlines derived from the org's fiscal-year end (org_settings, default
 * 12-31) in the caller's language, with items for the org's enabled
 * frameworks / listing venues `highlighted` and sorted first.
 *
 * Response: { items, today, timezone, market, fiscal_year_end, enabled_frameworks, locale }
 * National carbon market and CDP items carry `due_date: null` and a
 * `due_note` ("Per MEE annual notice") — dates are never invented.
 */
const REGIONS: CalendarRegion[] = ['CN', 'HK', 'EU', 'GLOBAL']

export default defineRoute({
  auth: 'session',
  methods: ['GET'],
  apiKeys: true,
  query: z.object({ region: q.string(100).optional(), fy: q.string(10).optional() }),
  handler: async (ctx) => {
    const sql = ctx.sql
    const settings = await loadOrgSettings(sql, ctx.orgId)
    const eff = effectiveSettings(settings)
    const locale = await resolveRequestLocale(sql, ctx.req, ctx.principal, settings)

    let enabledFrameworks: string[] = []
    try {
      enabledFrameworks = await enabledFrameworkIds(sql, ctx.orgId)
    } catch {
      enabledFrameworks = []
    }

    const regions = ctx.query.region
      ? ctx.query.region
          .split(',')
          .map((s) => s.trim().toUpperCase())
          .filter((s): s is CalendarRegion => (REGIONS as string[]).includes(s))
      : null
    const fyRaw = Number(ctx.query.fy)
    const fiscalYear = Number.isInteger(fyRaw) && fyRaw >= 2000 && fyRaw <= 2100 ? fyRaw : null

    const today = todayIn(eff.timezone)
    const items = buildCalendar({
      locale,
      today,
      fiscalYearEnd: eff.fiscal_year_end,
      enabledFrameworks,
      listingVenues: settings.listing_venues,
      regions,
      fiscalYear,
    })
    return {
      items,
      today,
      timezone: eff.timezone,
      market: settings.market,
      fiscal_year_end: eff.fiscal_year_end,
      enabled_frameworks: enabledFrameworks,
      locale,
    }
  },
})
