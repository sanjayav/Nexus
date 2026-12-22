/**
 * POST /api/reports { action, … } — the report lifecycle writes. Every entry
 * needs reports.view; the lifecycle functions (server/reports/lifecycle.ts) then
 * apply the per-report rules (owner, reviewer, signatory, gates). Publishing
 * and share links additionally need reports.publish.
 */
import * as crypto from 'node:crypto'
import { defineAction, type Registry } from '../http/registry.js'
import type { SessionContext } from '../http/context.js'
import { httpError } from '../http/errors.js'
import { created } from '../http/route.js'
import { firstRow } from '../platform/pgSql.js'
import {
  acceptValue,
  acquireLock,
  assignSection,
  createReport,
  finaliseSection,
  freeze,
  lock,
  markRead,
  recordResolution,
  releaseLock,
  reopenSection,
  returnSection,
  returnToDrafting,
  saveSection,
  sign,
  startReadThrough,
  submitSection,
  updateSettings,
  withdraw,
} from './lifecycle.js'
import { reportActionBodies as b, SECTION_BODY_MAX_CHARS } from '../../shared/contracts/reports.js'
import { actorOf } from './actor.js'
import { indexPublicToken } from '../platform/publicTokens.js'

const OK = { ok: true } as const

export const reportActions = {
  create: defineAction({
    permission: 'reports.view',
    schema: b.create,
    run: async (ctx: SessionContext, i) =>
      created(
        await createReport(ctx.sql, ctx.orgId, actorOf(ctx), {
          periodId: i.period_id,
          ownerId: i.owner_id,
          signatoryIds: i.signatory_ids,
          sectionKeys: i.section_keys,
          annualReportDate: i.annual_report_date ?? null,
          language: i.language ?? null,
        }),
      ),
  }),

  'update-settings': defineAction({
    permission: 'reports.view',
    schema: b['update-settings'],
    run: async (ctx: SessionContext, i) => {
      await updateSettings(ctx.sql, ctx.orgId, actorOf(ctx), {
        reportId: i.id,
        ownerId: i.owner_id,
        signatoryIds: i.signatory_ids,
        annualReportDate: i.annual_report_date,
      })
      return OK
    },
  }),

  'assign-section': defineAction({
    permission: 'reports.view',
    schema: b['assign-section'],
    run: async (ctx: SessionContext, i) => {
      await assignSection(ctx.sql, ctx.orgId, actorOf(ctx), {
        sectionId: i.section_id,
        ownerId: i.owner_id,
        reviewerId: i.reviewer_id,
        dueDate: i.due_date,
      })
      return OK
    },
  }),

  'acquire-lock': defineAction({
    permission: 'reports.view',
    schema: b['acquire-lock'],
    run: (ctx: SessionContext, i) => acquireLock(ctx.sql, ctx.orgId, actorOf(ctx), i.section_id),
  }),

  'release-lock': defineAction({
    permission: 'reports.view',
    schema: b['release-lock'],
    run: async (ctx: SessionContext, i) => {
      await releaseLock(ctx.sql, ctx.orgId, actorOf(ctx), i.section_id)
      return OK
    },
  }),

  'save-section': defineAction({
    permission: 'reports.view',
    schema: b['save-section'],
    run: (ctx: SessionContext, i) => {
      if (JSON.stringify(i.blocks).length > SECTION_BODY_MAX_CHARS)
        throw httpError.tooLarge('too_large', { log: 'report section body over limit' })
      return saveSection(ctx.sql, ctx.orgId, actorOf(ctx), {
        sectionId: i.section_id,
        baseRevision: i.base_revision,
        blocks: i.blocks,
        newCitations: i.new_citations.map((c) => ({ id: c.id, assignmentId: c.assignment_id })),
      })
    },
  }),

  'accept-value': defineAction({
    permission: 'reports.view',
    schema: b['accept-value'],
    run: async (ctx: SessionContext, i) => {
      await acceptValue(ctx.sql, ctx.orgId, actorOf(ctx), i.citation_id)
      return OK
    },
  }),

  'submit-section': defineAction({
    permission: 'reports.view',
    schema: b['submit-section'],
    run: async (ctx: SessionContext, i) => {
      await submitSection(ctx.sql, ctx.orgId, actorOf(ctx), i.section_id)
      return OK
    },
  }),

  'return-section': defineAction({
    permission: 'reports.view',
    schema: b['return-section'],
    run: async (ctx: SessionContext, i) => {
      await returnSection(ctx.sql, ctx.orgId, actorOf(ctx), i.section_id, i.note)
      return OK
    },
  }),

  'finalise-section': defineAction({
    permission: 'reports.view',
    schema: b['finalise-section'],
    run: async (ctx: SessionContext, i) => {
      await finaliseSection(ctx.sql, ctx.orgId, actorOf(ctx), i.section_id)
      return OK
    },
  }),

  'reopen-section': defineAction({
    permission: 'reports.view',
    schema: b['reopen-section'],
    run: async (ctx: SessionContext, i) => {
      await reopenSection(ctx.sql, ctx.orgId, actorOf(ctx), i.section_id, i.reason)
      return OK
    },
  }),

  'start-read-through': defineAction({
    permission: 'reports.view',
    schema: b['start-read-through'],
    run: async (ctx: SessionContext, i) => {
      await startReadThrough(ctx.sql, ctx.orgId, actorOf(ctx), i.id)
      return OK
    },
  }),

  'return-to-drafting': defineAction({
    permission: 'reports.view',
    schema: b['return-to-drafting'],
    run: async (ctx: SessionContext, i) => {
      await returnToDrafting(ctx.sql, ctx.orgId, actorOf(ctx), i.id, i.note)
      return OK
    },
  }),

  'mark-read': defineAction({
    permission: 'reports.view',
    schema: b['mark-read'],
    run: async (ctx: SessionContext, i) => {
      await markRead(ctx.sql, ctx.orgId, actorOf(ctx), i.id, i.reading_hash)
      return OK
    },
  }),

  freeze: defineAction({
    permission: 'reports.view',
    schema: b.freeze,
    run: async (ctx: SessionContext, i) => created(await freeze(ctx.sql, ctx.orgId, actorOf(ctx), i.id)),
  }),

  withdraw: defineAction({
    permission: 'reports.view',
    schema: b.withdraw,
    run: async (ctx: SessionContext, i) => {
      await withdraw(ctx.sql, ctx.orgId, actorOf(ctx), i.id, i.reason)
      return OK
    },
  }),

  sign: defineAction({
    permission: 'reports.view',
    schema: b.sign,
    run: async (ctx: SessionContext, i) => {
      await sign(ctx.sql, ctx.orgId, actorOf(ctx), i.id, i.version_id, i.content_hash, i.comment ?? null)
      return created(OK)
    },
  }),

  'record-resolution': defineAction({
    permission: 'reports.view',
    schema: b['record-resolution'],
    run: async (ctx: SessionContext, i) => {
      await recordResolution(ctx.sql, ctx.orgId, actorOf(ctx), {
        reportId: i.id,
        versionId: i.version_id,
        meetingDate: i.meeting_date,
        resolutionNo: i.resolution_no,
        session: i.session ?? null,
      })
      return OK
    },
  }),

  lock: defineAction({
    permission: 'reports.view',
    schema: b.lock,
    run: (ctx: SessionContext, i) => lock(ctx.sql, ctx.orgId, actorOf(ctx), i.id),
  }),

  publish: defineAction({
    permission: { allOf: ['reports.view', 'reports.publish'] },
    schema: b.publish,
    run: async (ctx: SessionContext, i) => {
      const a = actorOf(ctx)
      const who = (await ctx.sql`SELECT name FROM users WHERE id = ${a.id}`) as Array<{ name: string }>
      const { publish } = await import('./publish.js')
      return created(await publish(ctx.sql, ctx.orgId, a, i.id, who[0]?.name ?? a.email))
    },
  }),

  'create-share-link': defineAction({
    permission: { allOf: ['reports.view', 'reports.publish'] },
    schema: b['create-share-link'],
    run: async (ctx: SessionContext, i) => {
      const a = actorOf(ctx)
      const owned = await ctx.sql`SELECT id FROM report_artifacts WHERE id = ${i.artifact_id} AND org_id = ${ctx.orgId}`
      if (owned.length === 0) throw httpError.notFound()
      const token = crypto.randomBytes(24).toString('base64url')
      const passwordHash = i.password ? await (await import('bcryptjs')).default.hash(i.password, 10) : null
      const expiresAt = i.expires_in_days ? new Date(Date.now() + i.expires_in_days * 86_400_000).toISOString() : null
      // Public opens route through the control-plane token index (server/platform/publicTokens.ts).
      await indexPublicToken('report_share', token, ctx.orgId, ctx.db)
      const rows = await ctx.sql.transaction((txn) => [
        txn`INSERT INTO report_share_links (org_id, report_id, token, expires_at, password_hash, created_by)
            VALUES (${ctx.orgId}, ${i.artifact_id}, ${token}, ${expiresAt}, ${passwordHash}, ${a.id})
            RETURNING id, token, expires_at, created_at`,
        txn`INSERT INTO audit_log (org_id, user_id, action, resource_type, resource_id, details, ip_address)
            VALUES (${ctx.orgId}, ${a.id}, 'report.share_link_created', 'report_artifact', ${i.artifact_id},
                    ${JSON.stringify({ expires_at: expiresAt, password_protected: !!passwordHash })}::jsonb, ${a.ip})`,
      ])
      const link = firstRow(rows[0] ?? [], 'INSERT INTO report_share_links') as {
        id: string
        token: string
        expires_at: string | null
        created_at: string
      }
      return created({ ...link, url: `/public/report/${link.token}` })
    },
  }),

  'revoke-share-link': defineAction({
    permission: { allOf: ['reports.view', 'reports.publish'] },
    schema: b['revoke-share-link'],
    run: async (ctx: SessionContext, i) => {
      const a = actorOf(ctx)
      const rows = (await ctx.sql`
        UPDATE report_share_links SET is_active = false WHERE id = ${i.id} AND org_id = ${ctx.orgId} RETURNING report_id
      `) as Array<{ report_id: string }>
      const link = rows[0]
      if (!link) throw httpError.notFound()
      await ctx.sql`
        INSERT INTO audit_log (org_id, user_id, action, resource_type, resource_id, details, ip_address)
        VALUES (${ctx.orgId}, ${a.id}, 'report.share_link_revoked', 'report_artifact', ${link.report_id}, ${JSON.stringify({ link_id: i.id })}::jsonb, ${a.ip})
      `
      return OK
    },
  }),
} satisfies Registry<SessionContext>
