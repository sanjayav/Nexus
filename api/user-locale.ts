import { z } from 'zod'
import { route } from '../server/http/route.js'
import { httpError } from '../server/http/errors.js'
import { SUPPORTED_LOCALES } from '../server/i18n/messages.js'
import { loadUserLocale, resolveRequestLocale } from '../server/tenancy/orgSettings.js'
import { setUserLocale } from '../server/auth/repo.js'

/**
 * The signed-in user's language preference (users.locale).
 *
 *   GET /api/user-locale
 *     → { locale: 'en'|'zh'|'th'|null, resolved, supported }
 *       `locale` is the stored preference; `resolved` is what the server will
 *       use for this request (user.locale → Accept-Language → org market → en).
 *
 *   PUT /api/user-locale   { locale: 'en'|'zh'|'th'|null }   (POST accepted too)
 *     Self-service, any signed-in user. null clears the preference (the
 *     server then follows Accept-Language / the org market). Server-rendered
 *     notifications and emails use this value for the recipient.
 */
const bodySchema = z.object({ locale: z.enum(SUPPORTED_LOCALES).nullable() }).strict()

export default route({ auth: 'session' })
  .get({
    handler: async (ctx) => {
      const [locale, resolved] = await Promise.all([
        loadUserLocale(ctx.db, ctx.principal.sub),
        resolveRequestLocale(ctx.db, ctx.req, ctx.principal),
      ])
      return { locale, resolved, supported: SUPPORTED_LOCALES }
    },
  })
  .on(['PUT', 'POST'], {
    body: bodySchema,
    handler: async (ctx) => {
      if (!(await setUserLocale(ctx.db, ctx.principal.sub, ctx.orgId, ctx.body.locale))) throw httpError.notFound()
      const resolved = await resolveRequestLocale(ctx.db, ctx.req, ctx.principal)
      return { locale: ctx.body.locale, resolved, supported: SUPPORTED_LOCALES }
    },
  })
