import { route } from '../server/http/route.js'
import { httpError } from '../server/http/errors.js'
import { audit } from '../server/platform/audit.js'
import {
  loadOrgSettings,
  saveOrgSettings,
  orgSettingsPatchSchema,
  effectiveSettings,
  diffSettings,
} from '../server/tenancy/orgSettings.js'
import { describeAiAvailability } from '../server/ai/llm.js'

/**
 * Org market settings (China edition).
 *
 *   GET /api/org-settings
 *     Any authenticated member (JWT or API key): stored settings (or defaults),
 *     derived `effective` values and the AI availability for the org.
 *
 *   PUT /api/org-settings      — permission admin.org (PATCH accepted too)
 *     Partial OrgSettings patch (orgSettingsPatchSchema; unknown keys refused).
 *     Audit-logged as `org_settings.update` with a field-level diff.
 *
 * Data residency is fixed when the platform operator provisions the tenant
 * (organisations.region + org_settings.data_residency_region together). A
 * patch naming a different region is refused with 409 `residency_fixed`;
 * repeating the current value is a no-op.
 */
export default route({ auth: 'session' })
  .get({
    apiKeys: true,
    handler: async (ctx) => {
      const { stored, ...settings } = await loadOrgSettings(ctx.sql, ctx.orgId)
      return { settings, stored, effective: effectiveSettings(settings), ai: describeAiAvailability(settings) }
    },
  })
  .on(['PUT', 'PATCH'], {
    permission: 'admin.org',
    body: orgSettingsPatchSchema,
    handler: async (ctx) => {
      const t = ctx.principal
      const patch = { ...ctx.body }
      if ('data_residency_region' in patch) {
        const current = await loadOrgSettings(ctx.sql, t.org)
        if ((patch.data_residency_region ?? null) !== current.data_residency_region)
          throw httpError.conflict('residency_fixed')
        delete patch.data_residency_region
      }
      const { before, after } = await saveOrgSettings(ctx.sql, t.org, patch, t.sub)
      const changes = diffSettings(before, after)
      await audit({
        orgId: t.org,
        userId: ctx.userId,
        action: 'org_settings.update',
        resourceType: 'org_settings',
        resourceId: t.org,
        details: { changes, actor: t.sub, created: !before.stored },
        ip: ctx.ip,
      })
      return {
        settings: after,
        stored: true,
        effective: effectiveSettings(after),
        ai: describeAiAvailability(after),
        changes,
      }
    },
  })
