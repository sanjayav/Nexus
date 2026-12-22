import { z } from 'zod'
import { defineRoute } from '../../server/http/route.js'
import { httpError } from '../../server/http/errors.js'
import { uuid } from '../../server/http/validate.js'
import { acceptExtraction, extractionBelongsToOrg } from '../../server/ai/repo.js'

/**
 * POST /api/ai/accept-extraction
 *
 * Marks an `ai_extractions` row as accepted by the caller and links it to the
 * assignment whose value the user is about to save. Pure audit-trail
 * bookkeeping: the value itself travels through update-assignment.
 *
 * Org-scoped: the extraction's evidence must belong to the caller's org
 * (evidence.org_id, or the legacy data_value owner predicate), and so must
 * the assignment. Gated `data.upload`.
 */
const body = z.object({
  extractionId: uuid,
  assignmentId: uuid,
})

export default defineRoute({
  auth: 'session',
  methods: ['POST'],
  permission: 'data.upload',
  body,
  handler: async (ctx) => {
    const { extractionId, assignmentId } = ctx.body
    if (!(await extractionBelongsToOrg(ctx.sql, ctx.orgId, extractionId)))
      throw httpError.notFound('ai_extraction_not_found')

    if (!(await acceptExtraction(ctx.sql, ctx.orgId, { extractionId, assignmentId, userId: ctx.userId })))
      throw httpError.notFound('assignment_not_found')
    return { ok: true }
  },
})
