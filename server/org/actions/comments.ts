/** Assignment comment threads: view `comments`, actions add / resolve / reopen. */
import { httpError } from '../../http/errors.js'
import { created } from '../../http/route.js'
import { q } from '../../http/validate.js'
import { appendChainRecord } from '../../ledger/hashChain.js'
import { notify } from '../../notify/notify.js'
import { assertOwnedAll } from '../../collection/ownership.js'
import { assertAssignmentVisible } from '../../collection/collection.js'
import {
  addCommentBody,
  reopenCommentBody,
  resolveCommentBody,
  type AssignmentComment,
} from '../../../shared/contracts/org.js'
import { firstRow, orgAction, viewQuery, VIEW, type OrgContext } from '../kit.js'

const COMMENT_COLUMNS = `c.id, c.assignment_id, c.author_user_id, c.author_name, c.author_email, c.body, c.kind,
  c.parent_comment_id, c.mentioned_user_ids, c.is_request_for_review, c.resolved_at, c.resolved_by, c.created_at`

/** Resolve / reopen: the author, or anyone who approves. */
async function setResolved(ctx: OrgContext, id: string, resolved: boolean) {
  const { sql, orgId, principal } = ctx
  const rows = (await sql`
    SELECT c.author_email, c.assignment_id
      FROM assignment_comments c
      JOIN question_assignments qa ON qa.id = c.assignment_id
     WHERE c.id = ${id} AND qa.org_id = ${orgId}
  `) as Array<{ author_email: string; assignment_id: string }>
  const comment = rows[0]
  if (!comment) throw httpError.notFound()
  await assertAssignmentVisible(ctx, comment.assignment_id)
  const isAuthor = comment.author_email.toLowerCase() === (principal.email || '').toLowerCase()
  if (!isAuthor && !ctx.can('workflow.approve'))
    throw httpError.forbidden('forbidden', { details: { required: ['workflow.approve'] } })
  if (resolved) {
    await sql`UPDATE assignment_comments SET resolved_at = now(), resolved_by = ${principal.sub} WHERE id = ${id}`
  } else {
    await sql`UPDATE assignment_comments SET resolved_at = NULL, resolved_by = NULL WHERE id = ${id}`
  }
  return { ok: true }
}

export const views = {
  /** Flat list; the client builds the tree (replies are one level deep). Only on an assignment the caller may see. */
  comments: orgAction({
    permission: VIEW,
    schema: viewQuery('comments', { assignment_id: q.uuid() }),
    run: async (ctx, input) => {
      await assertAssignmentVisible(ctx, input.assignment_id)
      return ctx.sql.query(
        `SELECT ${COMMENT_COLUMNS}
           FROM assignment_comments c
           JOIN question_assignments qa ON qa.id = c.assignment_id
          WHERE c.assignment_id = $1 AND qa.org_id = $2
          ORDER BY c.created_at ASC`,
        [input.assignment_id, ctx.orgId],
      )
    },
  }),
}

export const actions = {
  'add-comment': orgAction({
    permission: 'member',
    schema: addCommentBody,
    run: async (ctx, b) => {
      const { sql, orgId, principal } = ctx
      const assignmentId = b.assignment_id
      await assertOwnedAll(sql, orgId, [['question_assignments', [assignmentId]]])
      await assertAssignmentVisible(ctx, assignmentId)
      const userRows = (await ctx.db`SELECT name, email FROM users WHERE id = ${principal.sub}`) as Array<{
        name: string
        email: string
      }>
      const u = userRows[0] ?? { name: principal.email, email: principal.email }

      // Replies to replies become siblings (one level deep).
      let parent: string | null = null
      if (b.parent_comment_id) {
        const p =
          (await sql`SELECT id, parent_comment_id FROM assignment_comments WHERE id = ${b.parent_comment_id} AND assignment_id = ${assignmentId}`) as Array<{
            id: string
            parent_comment_id: string | null
          }>
        if (p[0]) parent = p[0].parent_comment_id ?? p[0].id
      }

      // Only @mentions that match a member of this organisation are kept.
      const emails = (b.mentioned_user_emails ?? []).map((e) => e.trim().toLowerCase()).filter(Boolean)
      const mentioned =
        emails.length === 0
          ? []
          : ((await sql`
        SELECT DISTINCT u.id, u.email, u.name
          FROM users u
          JOIN org_members m ON m.user_id = u.id
         WHERE m.org_id = ${orgId} AND lower(u.email) = ANY(${emails})
      `) as Array<{ id: string; email: string; name: string }>)
      const mentionedIds = mentioned.map((r) => r.id)

      const requestReview = b.is_request_for_review === true
      const kind = b.kind || (requestReview ? 'review_decision' : 'comment')
      const rows = (await sql`
        INSERT INTO assignment_comments (
          assignment_id, author_user_id, author_name, author_email, body, kind,
          parent_comment_id, mentioned_user_ids, is_request_for_review
        ) VALUES (
          ${assignmentId}, ${principal.sub}, ${u.name}, ${u.email}, ${b.body}, ${kind},
          ${parent}, ${mentionedIds}, ${requestReview}
        )
        RETURNING id, assignment_id, author_user_id, author_name, author_email, body, kind,
                  parent_comment_id, mentioned_user_ids, is_request_for_review,
                  resolved_at, resolved_by, created_at
      `) as AssignmentComment[]

      const asgRows = (await sql`
        SELECT qa.assignee_email, qa.assignee_user_id, qa.gri_code, e.name AS entity_name
          FROM question_assignments qa LEFT JOIN org_entities e ON e.id = qa.entity_id AND e.org_id = qa.org_id
         WHERE qa.id = ${assignmentId} AND qa.org_id = ${orgId}
      `) as Array<{
        assignee_email: string
        assignee_user_id: string | null
        gri_code: string
        entity_name: string | null
      }>
      const asg = firstRow(asgRows)
      const disclosure = asg?.gri_code ?? 'a disclosure'
      const text = b.body.slice(0, 140)
      const notified = new Set<string>([u.email.toLowerCase()])

      // The assignee, then each @mention, then (on a review request) every reviewer / approver — each once.
      if (asg && !notified.has(asg.assignee_email.toLowerCase())) {
        notified.add(asg.assignee_email.toLowerCase())
        await notify({
          orgId,
          userId: asg.assignee_user_id,
          toEmail: asg.assignee_email,
          kind: 'comment',
          subject: `${u.name} commented on ${disclosure}`,
          body: text,
          message: { key: 'notify.comment', params: { actor: u.name, code: disclosure, text } },
          route: '/my-tasks',
          relatedAssignmentId: assignmentId,
        })
      }
      for (const m of mentioned) {
        if (notified.has(m.email.toLowerCase())) continue
        notified.add(m.email.toLowerCase())
        await notify({
          orgId,
          userId: m.id,
          toEmail: m.email,
          kind: 'mention',
          subject: `${u.name} mentioned you on ${disclosure}`,
          body: text,
          message: { key: 'notify.mention', params: { actor: u.name, code: disclosure, text } },
          route: '/my-tasks',
          relatedAssignmentId: assignmentId,
        })
      }
      if (requestReview) {
        const reviewers = (await sql`
          SELECT DISTINCT u.id AS user_id, u.email, u.name
            FROM users u
            JOIN user_roles ur ON ur.user_id = u.id
            JOIN role_permissions rp ON rp.role_id = ur.role_id
            JOIN permissions p ON p.id = rp.permission_id
           WHERE u.org_id = ${orgId} AND u.is_active = true
             AND p.resource = 'workflow' AND p.action IN ('review', 'approve')
        `) as Array<{ user_id: string | null; email: string; name: string }>
        for (const r of reviewers) {
          if (notified.has(r.email.toLowerCase())) continue
          notified.add(r.email.toLowerCase())
          await notify({
            orgId,
            userId: r.user_id,
            toEmail: r.email,
            kind: 'review_request',
            subject: `${u.name} requested a review on ${disclosure}`,
            body: text,
            message: { key: 'notify.review_request', params: { actor: u.name, code: disclosure, text } },
            route: '/work/review',
            relatedAssignmentId: assignmentId,
          })
        }
      }

      await appendChainRecord(sql, orgId, {
        record_type: 'comment_posted',
        reference_id: assignmentId,
        event_type: 'Submitted',
        facility_name: asg?.entity_name ?? null,
        metadata: {
          gri_code: asg?.gri_code ?? null,
          author: u.email,
          body_hash: b.body.slice(0, 120),
          mentions: mentionedIds.length,
          review_requested: requestReview,
        },
      })
      return created(rows[0])
    },
  }),

  'resolve-comment': orgAction({
    permission: 'member',
    schema: resolveCommentBody,
    run: (ctx, b) => setResolved(ctx, b.id, true),
  }),
  'reopen-comment': orgAction({
    permission: 'member',
    schema: reopenCommentBody,
    run: (ctx, b) => setResolved(ctx, b.id, false),
  }),
}
