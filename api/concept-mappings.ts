import { z } from 'zod'
import { route } from '../server/http/route.js'
import { httpError } from '../server/http/errors.js'
import { q, uuid } from '../server/http/validate.js'
import { loadOwnedDataValue, stampDataValueOrg } from '../server/tenancy/tenancy.js'
import { conceptMappings, conceptOfItem, conceptSummary, overrideDataValue } from '../server/data/repo.js'

/**
 * Linked-data API.
 *
 *   GET  /api/concept-mappings?concept_key=…            → mappings of a concept
 *   GET  /api/concept-mappings?questionnaire_item_id=…  → peers of one questionnaire item
 *   GET  /api/concept-mappings                          → concept_key summary
 *   POST /api/concept-mappings { action: 'override', data_value_id }
 *        → lock a data_value against propagation (data.approve)
 *
 * The GET variants need only a session: concept_mappings are global
 * reference metadata, no value crosses organisations. Overriding is gated
 * because is_overridden=true blocks future propagation.
 */
const listQuery = z.object({
  concept_key: q.string(200).optional(),
  questionnaire_item_id: q.string(200).optional(),
})

const overrideBody = z.object({
  action: z.literal('override'),
  data_value_id: uuid,
})

export default route({ auth: 'session' })
  .get({
    query: listQuery,
    handler: async (ctx) => {
      const { concept_key, questionnaire_item_id } = ctx.query
      const sql = ctx.sql
      if (concept_key) {
        return { concept_key, mappings: await conceptMappings(sql, concept_key) }
      }

      if (questionnaire_item_id) {
        // The concept this questionnaire item belongs to (if any) and its peers.
        const ck = await conceptOfItem(sql, questionnaire_item_id)
        if (ck === undefined) return { concept_key: null, mappings: [] }
        return { concept_key: ck, mappings: await conceptMappings(sql, ck) }
      }

      // No filter → concept_key + framework count, so the admin UI can browse what is mapped.
      return { concept_keys: await conceptSummary(sql) }
    },
  })
  .post({
    permission: 'data.approve',
    body: overrideBody,
    handler: async (ctx) => {
      // Tenant-scoped (server/tenancy/tenancy.ts): another organisation's value is a 404 and is never touched.
      const owned = await loadOwnedDataValue(ctx.sql, ctx.orgId, ctx.body.data_value_id)
      if (!owned) throw httpError.notFound('data_value_not_found')
      const updated = await overrideDataValue(ctx.sql, owned.id)
      if (!updated) throw httpError.notFound('data_value_not_found')
      await stampDataValueOrg(ctx.sql, owned.id, ctx.orgId)
      return { ok: true, ...updated }
    },
  })
