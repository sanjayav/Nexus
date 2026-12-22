/**
 * GET /api/reports?view=… for signed-in members (reports.view). Per-report
 * visibility (drafts, signatories, owners) is decided by the lifecycle rules in
 * server/reports/lifecycle.ts; the public, token-gated views are server/reports/public.ts.
 */
import { defineAction, type Registry } from '../http/registry.js'
import type { SessionContext } from '../http/context.js'
import { isPublicDemo } from '../auth/principal.js'
import { AppError, httpError } from '../http/errors.js'
import type { Sql } from '../platform/db.js'
import { readStoredBytes, requireStorage } from '../platform/storage.js'
import {
  buildContent,
  canEditSection,
  canManage,
  canReviewSection,
  canSeeDrafts,
  contentHashOf,
  labelOf,
  loadBundle,
  orgPeople,
  readingHashOf,
  reportGates,
  sectionFacts,
  visibleTo,
  type Actor,
} from './lifecycle.js'
import { loadSources, periodsOfYear } from './sources.js'
import {
  canFinaliseSection,
  canSubmitSection,
  isStale,
  sectionEditable,
  versionLabel,
} from '../../shared/reports/lifecycle.js'
import { OUTLINE_TEMPLATES, templateForMarket, feedsSection } from '../../shared/reports/outlines.js'
import { reportViewQueries as q } from '../../shared/contracts/reports.js'
import { actorOf } from './actor.js'

/** Vercel caps a function response at 4.5 MB; larger stored PDFs are served by signed URL. */
const STREAM_LIMIT_BYTES = 4 * 1024 * 1024

/** Drafts are visible to draft readers and to the owners of any section. */
function assertDraftAccess(a: Actor, sections: Array<{ owner_id: string | null }>): void {
  if (!canSeeDrafts(a) && !sections.some((s) => s.owner_id === a.id)) throw httpError.forbidden()
}

export const reportViews = {
  list: defineAction({
    permission: 'reports.view',
    schema: q.list,
    run: (ctx: SessionContext) => listView(ctx.sql, ctx.orgId, actorOf(ctx)),
  }),

  people: defineAction({
    permission: 'reports.view',
    schema: q.people,
    run: async (ctx: SessionContext) => {
      const a = actorOf(ctx)
      if (!canSeeDrafts(a)) throw httpError.forbidden()
      const people = await orgPeople(ctx.sql, ctx.orgId)
      return people.map((p) => ({
        id: p.id,
        name: p.name,
        email: p.email,
        canAuthor: p.permissions.includes('reports.author'),
        canReview: ['reports.author', 'reports.create', 'workflow.review', 'workflow.approve'].some((x) =>
          p.permissions.includes(x),
        ),
        canOwn: p.permissions.includes('reports.author') || p.permissions.includes('reports.create'),
        canSign: p.permissions.includes('reports.signoff'),
      }))
    },
  }),

  detail: defineAction({
    permission: 'reports.view',
    schema: q.detail,
    run: (ctx: SessionContext, input) => detailView(ctx.sql, ctx.orgId, actorOf(ctx), input.id, readOpts(ctx)),
  }),

  sources: defineAction({
    permission: 'reports.view',
    schema: q.sources,
    run: async (ctx: SessionContext, input) => {
      const b = await loadBundle(ctx.sql, ctx.orgId, input.id, readOpts(ctx))
      assertDraftAccess(actorOf(ctx), b.sections)
      const sources = await loadSources(
        ctx.sql,
        ctx.orgId,
        await periodsOfYear(ctx.sql, ctx.orgId, b.report.period_year),
      )
      const outline = OUTLINE_TEMPLATES[b.report.template].sections.find((s) => s.key === (input.section_key ?? ''))
      return [...sources.values()].map((s) => ({
        assignmentId: s.assignmentId,
        frameworkId: s.frameworkId,
        code: s.code,
        lineItem: s.lineItem,
        lineItemZh: s.lineItemZh,
        entityName: s.entityName,
        status: s.status,
        unit: s.approval?.unit ?? s.unit,
        value: s.approval?.valueText ?? s.value,
        approved: !!s.approval,
        approvalId: s.approval?.approvalId ?? null,
        approvedAt: s.approval?.approvedAt ?? null,
        approvedByName: s.approval?.approvedByName ?? null,
        suggested: outline ? feedsSection(outline, s.code) : false,
      }))
    },
  }),

  preview: defineAction({
    permission: 'reports.view',
    schema: q.preview,
    run: async (ctx: SessionContext, input) => {
      const b = await loadBundle(ctx.sql, ctx.orgId, input.id, readOpts(ctx))
      assertDraftAccess(actorOf(ctx), b.sections)
      const content = await buildContent(ctx.sql, ctx.orgId, b.report, b.sections, b.citations)
      return {
        content,
        readingHash: readingHashOf(content),
        citations: b.citations.map((c) => ({ id: c.id, status: c.status })),
      }
    },
  }),

  version: defineAction({
    permission: 'reports.view',
    schema: q.version,
    run: async (ctx: SessionContext, input) => {
      const { v } = await visibleVersion(ctx, input.id, input.version_id)
      return {
        id: v.id,
        label: labelOf(v),
        state: v.state,
        contentHash: v.content_hash,
        recomputedHash: contentHashOf(v.snapshot),
        content: v.snapshot,
      }
    },
  }),

  'version-pdf': defineAction({
    permission: 'reports.view',
    schema: q['version-pdf'],
    run: async (ctx: SessionContext, input) => {
      const { b, v } = await visibleVersion(ctx, input.id, input.version_id)
      const { candidatePdf } = await import('./publish.js')
      const out = await candidatePdf(ctx.sql, ctx.orgId, b, v)
      return ctx.send.file({
        bytes: out.bytes,
        contentType: 'application/pdf',
        filename: out.filename,
        disposition: 'inline',
        headers: { 'X-Content-Hash': v.content_hash },
      })
    },
  }),

  artifacts: defineAction({
    permission: 'reports.view',
    schema: q.artifacts,
    run: (ctx: SessionContext) => ctx.sql`
      SELECT ra.id, ra.report_id, ra.report_version_id, ra.period_id, ra.framework_id, ra.version, ra.pdf_sha256, ra.pdf_size,
             ra.content_sha256, ra.is_draft, ra.verification_token, ra.published_at, ra.anchored_at,
             COALESCE(ra.locale, ra.metadata->>'locale') AS locale, ra.metadata->>'label' AS label,
             u.name AS published_by_name, rp.year AS period_year, r.title AS report_title
      FROM report_artifacts ra
      LEFT JOIN users u ON u.id = ra.published_by
      LEFT JOIN reporting_periods rp ON rp.id = ra.period_id
      LEFT JOIN reports r ON r.id = ra.report_id
      WHERE ra.org_id = ${ctx.orgId}
      ORDER BY ra.published_at DESC
      LIMIT 100
    `,
  }),

  'artifact-pdf': defineAction({
    permission: 'reports.view',
    schema: q['artifact-pdf'],
    run: async (ctx: SessionContext, input) => {
      const rows = (await ctx.sql`
        SELECT ra.pdf_content, ra.pdf_storage_path, ra.pdf_size, ra.pdf_sha256, ra.verification_token, ra.framework_id, r.title, ra.metadata->>'label' AS label
        FROM report_artifacts ra LEFT JOIN reports r ON r.id = ra.report_id
        WHERE ra.id = ${input.id} AND ra.org_id = ${ctx.orgId}
      `) as Array<{
        pdf_content: Buffer | null
        pdf_storage_path: string | null
        pdf_size: number | string | null
        pdf_sha256: string
        verification_token: string
        framework_id: string
        title: string | null
        label: string | null
      }>
      const r = rows.at(0)
      if (!r) throw httpError.notFound()
      const filename = r.title
        ? `${r.title}-${r.label ?? ''}.pdf`
        : `report-${r.framework_id}-${r.verification_token}.pdf`
      ctx.header('X-Report-Sha256', r.pdf_sha256)
      ctx.header('Cache-Control', 'private, no-store')
      // Above the serverless response limit, hand the browser a 60-second signed URL instead of the bytes.
      if (r.pdf_storage_path && Number(r.pdf_size ?? 0) > STREAM_LIMIT_BYTES) {
        return ctx.send.redirect(
          await requireStorage().signedDownloadUrl('report-artifacts', r.pdf_storage_path, { downloadAs: filename }),
        )
      }
      const pdf = await readStoredBytes('report-artifacts', { storagePath: r.pdf_storage_path, bytes: r.pdf_content })
      if (!pdf) throw httpError.notFound()
      return ctx.send.file({ bytes: pdf, contentType: 'application/pdf', filename, disposition: 'attachment' })
    },
  }),

  'artifact-docx': defineAction({
    permission: 'reports.view',
    schema: q['artifact-docx'],
    run: async (ctx: SessionContext, input) => {
      const { generateDocx } = await import('./docx.js')
      const out = await generateDocx(ctx.sql, { orgId: ctx.orgId, reportArtifactId: input.id })
      return ctx.send.file({
        bytes: out.bytes,
        contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        filename: out.filenameUtf8 || out.filename,
        headers: { 'X-Report-Sha256': out.sha256 },
      })
    },
  }),

  impact: defineAction({
    permission: 'reports.view',
    schema: q.impact,
    run: async (ctx: SessionContext, input) => {
      const rows = (await ctx.sql`
        SELECT DISTINCT r.id AS report_id, r.title AS report_title, r.state AS report_state,
               s.id AS section_id, s.number AS section_number, s.title AS section_title
        FROM report_citations c
        JOIN report_sections s ON s.id = c.section_id
        JOIN reports r ON r.id = c.report_id
        WHERE c.org_id = ${ctx.orgId} AND c.assignment_id = ${input.assignment_id}
        ORDER BY r.title, s.number
      `) as Array<Record<string, string>>
      return {
        citations: rows.map((x) => ({
          reportId: x.report_id,
          reportTitle: x.report_title,
          reportState: x.report_state,
          sectionId: x.section_id,
          sectionNumber: x.section_number,
          sectionTitle: x.section_title,
        })),
      }
    },
  }),

  history: defineAction({
    permission: 'reports.view',
    schema: q.history,
    run: async (ctx: SessionContext, input) => {
      const b = await loadBundle(ctx.sql, ctx.orgId, input.id, readOpts(ctx))
      if (!visibleTo(b.report, actorOf(ctx))) throw httpError.notFound()
      return ctx.sql`
        SELECT al.id, al.action, al.details, al.created_at, u.name AS actor_name
        FROM audit_log al LEFT JOIN users u ON u.id = al.user_id
        WHERE al.org_id = ${ctx.orgId} AND al.resource_type = 'report' AND al.resource_id = ${input.id}
          AND al.action <> 'report.section_saved'
        ORDER BY al.created_at DESC
        LIMIT 200
      `
    },
  }),
} satisfies Registry<SessionContext>

/**
 * Reading a report reconciles its stale flags (server/reports/lifecycle.ts reconcile),
 * which writes. The read-only public demo reads the same view without writing.
 */
function readOpts(ctx: SessionContext): { persist: boolean } {
  return { persist: !isPublicDemo(ctx.principal) }
}

async function visibleVersion(ctx: SessionContext, reportId: string, versionId: string) {
  const b = await loadBundle(ctx.sql, ctx.orgId, reportId, readOpts(ctx))
  if (!visibleTo(b.report, actorOf(ctx))) throw httpError.notFound()
  const v = b.versions.find((x) => x.id === versionId)
  if (!v) throw new AppError(404, 'not_found', { log: `report ${reportId} has no version ${versionId}` })
  return { b, v }
}

async function listView(sql: Sql, orgId: string, a: Actor) {
  const rows = (await sql`
    SELECT r.id, r.title, r.state, r.period_id, r.framework_id, r.language, r.owner_id, u.name AS owner_name, r.signatory_ids,
           rp.year, r.updated_at,
           (SELECT COUNT(*)::int FROM report_sections s WHERE s.report_id = r.id) AS total,
           (SELECT COUNT(*)::int FROM report_sections s WHERE s.report_id = r.id AND s.status = 'final') AS final,
           (SELECT COUNT(*)::int FROM report_sections s WHERE s.report_id = r.id AND s.status = 'in_review') AS in_review,
           (SELECT COUNT(*)::int FROM report_sections s WHERE s.report_id = r.id AND s.owner_id = ${a.id}) AS mine,
           (SELECT COUNT(*)::int FROM report_sections s WHERE s.report_id = r.id AND s.stale) AS stale,
           (SELECT MIN(s.due_date)::text FROM report_sections s WHERE s.report_id = r.id AND s.status <> 'final') AS next_due,
           v.id AS version_id, v.major, v.minor, v.rc, v.state AS version_state, v.content_hash,
           EXISTS (SELECT 1 FROM report_signatures sg WHERE sg.version_id = v.id AND sg.signer_id = ${a.id} AND sg.voided_at IS NULL) AS i_signed
    FROM reports r
    JOIN reporting_periods rp ON rp.id = r.period_id
    LEFT JOIN users u ON u.id = r.owner_id
    LEFT JOIN LATERAL (
      SELECT * FROM report_versions v WHERE v.report_id = r.id AND v.state <> 'withdrawn' ORDER BY v.frozen_at DESC LIMIT 1
    ) v ON true
    WHERE r.org_id = ${orgId}
    ORDER BY rp.year DESC, r.created_at DESC
  `) as Array<Record<string, unknown>>
  const periods = canSeeDrafts(a)
    ? await sql`
    SELECT rp.id, rp.year, rp.framework_id, rp.label, rp.status,
           EXISTS (SELECT 1 FROM reports r WHERE r.period_id = rp.id) AS has_report
    FROM reporting_periods rp WHERE rp.org_id = ${orgId} ORDER BY rp.year DESC, rp.framework_id
  `
    : []
  const country =
    ((await sql`SELECT country FROM organisations WHERE id = ${orgId}`) as Array<{ country: string | null }>)[0]
      ?.country ?? null
  const reports = rows
    .filter((r) => visibleTo({ state: r.state, signatory_ids: (r.signatory_ids as string[] | null) ?? [] } as never, a))
    .map((r) => {
      const signatories = (r.signatory_ids as string[] | null) ?? []
      return {
        id: r.id,
        title: r.title,
        state: r.state,
        periodId: r.period_id,
        frameworkId: r.framework_id,
        language: r.language,
        year: r.year,
        ownerId: r.owner_id,
        ownerName: r.owner_name,
        updatedAt: r.updated_at,
        nextDue: r.next_due ?? null,
        sections: { total: r.total, final: r.final, inReview: r.in_review, mine: r.mine, stale: r.stale },
        currentVersion: r.version_id
          ? {
              id: r.version_id,
              state: r.version_state,
              contentHash: r.content_hash,
              label:
                r.version_state === 'candidate'
                  ? versionLabel(r.major as number, r.minor as number, r.rc as number)
                  : versionLabel(r.major as number, r.minor as number, null),
            }
          : null,
        isSignatory: signatories.includes(a.id),
        awaitingMySignature:
          signatories.includes(a.id) && r.state === 'pending_signoff' && r.version_state === 'candidate' && !r.i_signed,
      }
    })
  const template = templateForMarket(country)
  return {
    reports,
    periods,
    template,
    outline: OUTLINE_TEMPLATES[template].sections.map((s) => ({
      key: s.key,
      number: s.number,
      chapter: s.chapter,
      title: s.title,
      mandatory: s.mandatory,
    })),
    can: { create: a.permissions.has('reports.create') },
  }
}

async function detailView(sql: Sql, orgId: string, a: Actor, id: string, opts: { persist: boolean }) {
  const b = await loadBundle(sql, orgId, id, opts)
  if (!visibleTo(b.report, a)) throw httpError.notFound()
  const drafts = canSeeDrafts(a) || b.sections.some((s) => s.owner_id === a.id || s.reviewer_id === a.id)
  const people = await orgPeople(sql, orgId)
  const nameOf = (uid: string) => people.find((p) => p.id === uid)?.name ?? null
  const gates = await reportGates(sql, orgId, b, a)
  const artifact = (await sql`
    SELECT id, verification_token, pdf_sha256, published_at FROM report_artifacts
    WHERE report_id = ${b.report.id} ORDER BY published_at DESC LIMIT 1
  `) as Array<{ id: string; verification_token: string; pdf_sha256: string; published_at: string }>
  const r = b.report
  const open = r.state === 'drafting' || r.state === 'in_review'
  return {
    report: {
      id: r.id,
      title: r.title,
      state: r.state,
      language: r.language,
      template: r.template,
      frameworkId: r.framework_id,
      periodId: r.period_id,
      year: r.period_year,
      ownerId: r.owner_id,
      ownerName: r.owner_name,
      signatories: r.signatory_ids.map((uid) => ({ id: uid, name: nameOf(uid) })),
      annualReportDate: r.annual_report_date,
      revision: r.revision,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    },
    me: {
      id: a.id,
      canManage: canManage(r, a),
      canSeeDrafts: drafts,
      isSignatory: r.signatory_ids.includes(a.id) && a.permissions.has('reports.signoff'),
      canPublish: a.permissions.has('reports.publish') && canManage(r, a),
    },
    sections: b.sections.map((s) => {
      const facts = sectionFacts(s, b.citations)
      const lockActive = !!(s.lock_user_id && s.lock_expires_at && new Date(s.lock_expires_at) > new Date())
      return {
        id: s.id,
        key: s.template_key,
        number: s.number,
        chapter: s.chapter,
        title: s.title,
        mandatory: s.mandatory,
        ownerId: s.owner_id,
        ownerName: s.owner_name,
        reviewerId: s.reviewer_id,
        reviewerName: s.reviewer_name,
        dueDate: s.due_date,
        status: s.status,
        stale: s.stale,
        revision: s.revision,
        returnNote: s.return_note,
        submittedBy: s.submitted_by,
        finalisedByName: s.finalised_by_name,
        finalisedAt: s.finalised_at,
        body: drafts ? s.body : null,
        lock: lockActive ? { userId: s.lock_user_id, userName: s.lock_user_name, until: s.lock_expires_at } : null,
        citations: {
          total: facts.citations.length,
          pending: facts.citations.filter((c) => c.status === 'unapproved' || c.status === 'available').length,
          stale: facts.citations.filter((c) => isStale(c.status)).length,
        },
        can: {
          edit: canEditSection(r, s, a) && sectionEditable(r.state, s.status),
          submit: canEditSection(r, s, a) && s.status === 'drafting' && open,
          review: canReviewSection(r, s, a) && s.status === 'in_review' && open,
          reopen:
            (canReviewSection(r, s, a) || canManage(r, a)) &&
            (s.status === 'final' || s.status === 'in_review') &&
            open,
          assign: canManage(r, a) && open,
          accept: canEditSection(r, s, a) && s.status !== 'final' && open,
        },
        gates: { submit: canSubmitSection(facts), finalise: canFinaliseSection(facts, a.id) },
      }
    }),
    citations: drafts
      ? b.citations.map((c) => ({
          id: c.id,
          sectionId: c.section_id,
          assignmentId: c.assignment_id,
          label: c.label,
          code: c.code,
          value: c.value,
          unit: c.unit,
          approvedAt: c.approved_at,
          approvedByName: c.approved_by_name,
          approvalId: c.approval_id,
          status: c.status,
          current: c.current,
        }))
      : [],
    versions: b.versions.map((v) => ({
      id: v.id,
      label: labelOf(v),
      candidateLabel: versionLabel(v.major, v.minor, v.rc),
      state: v.state,
      contentHash: v.content_hash,
      frozenAt: v.frozen_at,
      frozenBy: v.frozen_by,
      frozenByName: v.frozen_by_name,
      withdrawnAt: v.withdrawn_at,
      withdrawReason: v.withdraw_reason,
      board: v.board_meeting_date
        ? { meetingDate: v.board_meeting_date, resolutionNo: v.board_resolution_no, session: v.board_session }
        : null,
      lockedAt: v.locked_at,
      publishedAt: v.published_at,
      signatures: b.signatures
        .filter((s) => s.version_id === v.id)
        .map((s) => ({
          signerId: s.signer_id,
          signerName: s.signer_name,
          signedAt: s.signed_at,
          voided: !!s.voided_at,
          contentHash: s.content_hash,
        })),
    })),
    gates: {
      ...gates,
      requiredReaders: gates.requiredReaders.map((uid) => ({
        id: uid,
        name: nameOf(uid),
        read: b.receipts.some((x) => x.user_id === uid && x.content_hash === gates.readingHash),
      })),
      iHaveRead: b.receipts.some((x) => x.user_id === a.id && x.content_hash === gates.readingHash),
    },
    artifact: artifact[0]
      ? {
          id: artifact[0].id,
          verificationToken: artifact[0].verification_token,
          pdfSha256: artifact[0].pdf_sha256,
          publishedAt: artifact[0].published_at,
        }
      : null,
  }
}
