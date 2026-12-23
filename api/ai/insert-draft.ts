import { z } from 'zod'
import { route } from '../../server/http/route.js'
import { httpError } from '../../server/http/errors.js'
import { describeError, log } from '../../server/http/log.js'
import { q } from '../../server/http/validate.js'
import { audit } from '../../server/platform/audit.js'
import { normalizeLocale, t } from '../../server/i18n/messages.js'
import { aiLabel } from '../../server/ai/llm.js'
import { draftToBlocks, placeBlocks } from '../../server/ai/insertDraft.js'
import { findDraft, insertDraftInsertion, reportSectionBody, sectionProvenance } from '../../server/ai/repo.js'
import { saveSection } from '../../server/reports/lifecycle.js'
import { actorOf } from '../../server/reports/actor.js'
import { reportBlockSchema, SECTION_BODY_MAX_CHARS } from '../../shared/contracts/reports.js'
import {
  AI_DRAFT_ACTIONS,
  aiInsertDraftRequestSchema,
  type AiDraftAction,
  type AiInsertDraftResponse,
  type AiSectionProvenance,
} from '../../shared/contracts/ai.js'

/**
 * Accepted AI drafts in report sections (shared/contracts/ai.ts).
 *
 * POST /api/ai/insert-draft — put a stored draft (POST /api/ai/draft →
 *   `draftId`; only the person who generated it) into a report section: appended, after a block, or in place of
 *   the blocks it rewrites. Cited values become report citations. The save
 *   goes through the report lifecycle (server/reports/lifecycle.ts
 *   saveSection): the caller must be allowed to edit the section, the section
 *   must be editable, `baseRevision` must be current (409 conflict) and the
 *   edit lease free (423). No model is called.
 * GET  /api/ai/insert-draft?section_id=… — which blocks of the section hold
 *   AI-generated text, so the label can be shown on them.
 *
 * Both need `reports.view`, like every report action; a read-only
 * organisation (expired trial, public demo) cannot insert.
 */
const provenanceQuery = z.object({ section_id: q.uuid() })
const blocksSchema = z.array(reportBlockSchema)

const isDraftAction = (a: string): a is AiDraftAction => (AI_DRAFT_ACTIONS as readonly string[]).includes(a)

export default route({ auth: 'session', permission: 'reports.view' })
  .get({
    query: provenanceQuery,
    handler: async (ctx): Promise<AiSectionProvenance> => {
      const sectionId = ctx.query.section_id
      const section = await reportSectionBody(ctx.sql, ctx.orgId, sectionId)
      if (!section) throw httpError.notFound()
      const present = new Set((section.body?.blocks ?? []).map((b) => b.id))
      const rows = await sectionProvenance(ctx.sql, ctx.orgId, sectionId)
      const seen = new Set<string>()
      return {
        sectionId,
        ai_label: t(ctx.locale, 'ai.label'),
        blocks: rows
          // Newest insertion wins for a block; blocks since deleted are not reported.
          .filter((r) => present.has(r.block_id) && !seen.has(r.block_id) && seen.add(r.block_id))
          .map((r) => ({
            blockId: r.block_id,
            draftId: r.draft_id,
            action: isDraftAction(r.action) ? r.action : 'draft',
            ai_provider: r.provider,
            ai_model: r.model,
            insertedAt: r.inserted_at instanceof Date ? r.inserted_at.toISOString() : r.inserted_at,
            insertedByName: r.inserted_by_name,
          })),
      }
    },
  })
  .post({
    apiKeys: false,
    body: aiInsertDraftRequestSchema,
    handler: async (ctx): Promise<AiInsertDraftResponse> => {
      const input = ctx.body
      const draft = await findDraft(ctx.sql, ctx.orgId, ctx.userId, input.draftId)
      if (!draft) throw httpError.notFound('ai_draft_not_found')
      const section = await reportSectionBody(ctx.sql, ctx.orgId, input.sectionId)
      if (!section) throw httpError.notFound()

      const { blocks: added, newCitations } = draftToBlocks(draft.segments, draft.citations)
      if (added.length === 0) throw httpError.unprocessable('ai_draft_empty')
      const existing = blocksSchema.parse(section.body?.blocks ?? [])
      const placed = placeBlocks(existing, added, input)
      if (!placed.ok) throw httpError.conflict('ai_block_not_found', { details: { blockId: placed.missing } })
      if (JSON.stringify(placed.blocks).length > SECTION_BODY_MAX_CHARS)
        throw httpError.tooLarge('too_large', { log: 'report section body over limit' })

      const saved = await saveSection(ctx.sql, ctx.orgId, actorOf(ctx), {
        sectionId: input.sectionId,
        baseRevision: input.baseRevision,
        blocks: placed.blocks,
        newCitations,
      })
      const blockIds = added.map((b) => b.id)
      try {
        await insertDraftInsertion(ctx.sql, {
          orgId: ctx.orgId,
          draftId: draft.id,
          sectionId: input.sectionId,
          blockIds,
          userId: ctx.userId,
        })
      } catch (err) {
        log.error('ai_draft_insertion_record_failed', { requestId: ctx.requestId, ...describeError(err) })
      }
      await audit({
        orgId: ctx.orgId,
        userId: ctx.userId,
        action: 'ai.draft_inserted',
        resourceType: 'report_section',
        resourceId: input.sectionId,
        details: {
          draft_id: draft.id,
          report_id: section.report_id,
          blocks: blockIds.length,
          citations: newCitations.length,
          replaced: input.replaceBlockIds?.length ?? 0,
          revision: saved.revision,
          ai_generated: true,
          request_id: ctx.requestId,
        },
        ip: ctx.ip || null,
      })
      const provider =
        draft.provider === 'anthropic' || draft.provider === 'openai_compatible' ? draft.provider : undefined
      return {
        revision: saved.revision,
        blockIds,
        citationIds: newCitations.map((c) => c.id),
        ...aiLabel(normalizeLocale(draft.locale) ?? ctx.locale, { provider, model: draft.model ?? undefined }),
      }
    },
  })
