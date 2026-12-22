import { z } from 'zod'
import { defineRoute } from '../../server/http/route.js'
import { httpError } from '../../server/http/errors.js'
import { validateIxbrl } from '../../server/reports/ixbrl.js'

/**
 * POST /api/ixbrl/validate   { xhtml: string }
 * Structural inline-XBRL checks (well-formedness, ref integrity, concept-name
 * presence, numeric parsability, ISO dates) → { valid, errors[], warnings[], stats }.
 *
 * A production filing still needs a certified taxonomy validator (CoreFiling,
 * ParsePort, IRIS Carbon); this catches structural issues but does not run
 * the full EFRAG ESRS linkbase.
 */
const MAX_XHTML_CHARS = 5_000_000

export default defineRoute({
  auth: 'session',
  methods: ['POST'],
  permission: 'reports.view',
  body: z.object({ xhtml: z.string().min(1) }),
  handler: (ctx) => {
    if (ctx.body.xhtml.length > MAX_XHTML_CHARS) throw httpError.tooLarge()
    return validateIxbrl(ctx.body.xhtml)
  },
})
