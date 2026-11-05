/**
 * /api/reports — the report lifecycle (M9–M11) and every published output.
 *
 * Public (no session; token-gated):
 *   GET ?view=verify&token=        recompute and check a published report's hashes
 *   GET ?view=public&token=        a published report behind a share link (optional password)
 *
 * Authenticated (reports.view, then per-action rules in api/_reportLifecycle.ts):
 *   GET ?view=list | detail&id | people | sources&id | preview&id | version&id&version_id
 *       | version-pdf&id&version_id | artifacts | artifact-pdf&id | artifact-docx&id
 *       | impact&assignment_id | history&id
 *   POST { action, … }  create, update-settings, assign-section, acquire-lock, release-lock,
 *       save-section, accept-value, submit-section, return-section, finalise-section,
 *       reopen-section, start-read-through, return-to-drafting, mark-read, freeze,
 *       withdraw, sign, record-resolution, lock, publish, create-share-link, revoke-share-link
 *
 * Errors: `{ error, code, failures? }` — `failures` lists the gates that refused
 * (shared/reports/lifecycle.ts), so the UI can name each blocker.
 */
import type { VercelRequest, VercelResponse } from '@vercel/node'
import * as crypto from 'crypto'
import { z } from 'zod'
import { getDb, type Sql } from '../_db.js'
import { cors, getDbForToken, loadPermissions, verifyToken } from '../_auth.js'
import { contentDisposition } from '../_http.js'
import { checkRateLimit, clientIp } from '../_rateLimit.js'
import {
  ReportError, acceptValue, acquireLock, assignSection, buildContent, canEditSection, canManage, canReviewSection,
  canSeeDrafts, contentHashOf, createReport, finaliseSection, freeze, labelOf, loadBundle, lock, markRead,
  orgPeople, readingHashOf, recordResolution, releaseLock, reopenSection, reportGates, returnSection,
  returnToDrafting, saveSection, sectionFacts, sha256Hex, sign, startReadThrough, submitSection, updateSettings,
  visibleTo, withdraw, dateOnly, type Actor, type ReportContent,
} from '../_reportLifecycle.js'
import { loadSources, periodsOfYear } from '../_reportSources.js'
import { canFinaliseSection, canSubmitSection, isStale, sectionEditable, versionLabel } from '../../shared/reports/lifecycle.js'
import { OUTLINE_TEMPLATES, templateForMarket, feedsSection } from '../../shared/reports/outlines.js'

const uuid = z.guid()
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const runSchema = z.union([
  z.object({ t: z.literal('text'), text: z.string().max(20_000) }),
  z.object({ t: z.literal('cite'), id: uuid }),
])
const blockSchema = z.object({ id: z.string().min(1).max(64), type: z.enum(['p', 'h']), runs: z.array(runSchema).max(400) })

const actionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('create'), period_id: uuid, owner_id: uuid.optional(), signatory_ids: z.array(uuid).max(12).optional(),
    section_keys: z.array(z.string().max(40)).max(40).optional(), annual_report_date: isoDate.nullable().optional(), language: z.enum(['zh', 'en']).optional() }),
  z.object({ action: z.literal('update-settings'), id: uuid, owner_id: uuid.optional(), signatory_ids: z.array(uuid).max(12).optional(), annual_report_date: isoDate.nullable().optional() }),
  z.object({ action: z.literal('assign-section'), section_id: uuid, owner_id: uuid.nullable(), reviewer_id: uuid.nullable(), due_date: isoDate.nullable() }),
  z.object({ action: z.literal('acquire-lock'), section_id: uuid }),
  z.object({ action: z.literal('release-lock'), section_id: uuid }),
  z.object({ action: z.literal('save-section'), section_id: uuid, base_revision: z.number().int().min(0), blocks: z.array(blockSchema).max(400),
    new_citations: z.array(z.object({ id: uuid, assignment_id: uuid })).max(200).default([]) }),
  z.object({ action: z.literal('accept-value'), citation_id: uuid }),
  z.object({ action: z.literal('submit-section'), section_id: uuid }),
  z.object({ action: z.literal('return-section'), section_id: uuid, note: z.string().max(4000) }),
  z.object({ action: z.literal('finalise-section'), section_id: uuid }),
  z.object({ action: z.literal('reopen-section'), section_id: uuid, reason: z.string().max(4000) }),
  z.object({ action: z.literal('start-read-through'), id: uuid }),
  z.object({ action: z.literal('return-to-drafting'), id: uuid, note: z.string().max(4000) }),
  z.object({ action: z.literal('mark-read'), id: uuid, reading_hash: z.string().regex(/^[0-9a-f]{64}$/) }),
  z.object({ action: z.literal('freeze'), id: uuid }),
  z.object({ action: z.literal('withdraw'), id: uuid, reason: z.string().max(4000) }),
  z.object({ action: z.literal('sign'), id: uuid, version_id: uuid, content_hash: z.string().regex(/^[0-9a-f]{64}$/), comment: z.string().max(2000).nullable().optional() }),
  z.object({ action: z.literal('record-resolution'), id: uuid, version_id: uuid, meeting_date: z.string().max(10), resolution_no: z.string().max(120), session: z.string().max(120).nullable().optional() }),
  z.object({ action: z.literal('lock'), id: uuid }),
  z.object({ action: z.literal('publish'), id: uuid, base_url: z.string().url().max(300).optional() }),
  z.object({ action: z.literal('create-share-link'), artifact_id: uuid, expires_in_days: z.number().int().min(0).max(3650).optional(), password: z.string().min(4).max(200).optional() }),
  z.object({ action: z.literal('revoke-share-link'), id: uuid }),
])

function sendError(res: VercelResponse, e: unknown) {
  if (e instanceof ReportError) return res.status(e.status).json({ error: e.message, code: e.code, ...(e.failures ? { failures: e.failures } : {}) })
  // eslint-disable-next-line no-console
  console.error('[reports]', e instanceof Error ? e.message : e)
  return res.status(500).json({ error: 'Report request failed', code: 'server_error' })
}

function originOf(req: VercelRequest, explicit?: string): string {
  if (explicit) return explicit.replace(/\/$/, '')
  const proto = req.headers['x-forwarded-proto'] ?? 'https'
  return `${proto}://${req.headers.host ?? 'app.aeiforo.com'}`
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  cors(res, req)
  if (req.method === 'OPTIONS') return res.status(204).end()
  const view = req.method === 'GET' ? String(req.query.view || '') : ''

  if (view === 'verify' || view === 'public') {
    try {
      const ok = await checkRateLimit(req, res, { key: `reports:${view}:${clientIp(req)}`, windowSeconds: 60, max: 60 })
      if (!ok) return
      return view === 'verify' ? await verifyView(getDb(), req, res) : await publicView(getDb(), req, res)
    } catch (e) { return sendError(res, e) }
  }

  const token = await verifyToken(req)
  if (!token) return res.status(401).json({ error: 'Unauthorized' })
  const loaded = await loadPermissions(token)
  if (!loaded) return res.status(401).json({ error: 'Unauthorized' })
  if (!loaded.permissions.has('reports.view')) return res.status(403).json({ error: 'Forbidden', code: 'forbidden' })
  const sql = getDbForToken(token)
  const actor: Actor = {
    id: token.sub, email: token.email, permissions: loaded.permissions,
    ip: clientIp(req) ?? null,
  }
  const orgId = token.org

  try {
    if (req.method === 'GET') return await getView(sql, orgId, actor, view, req, res)
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })
    const parsed = actionSchema.safeParse(req.body ?? {})
    if (!parsed.success) return res.status(400).json({ error: 'Invalid request', code: 'invalid', issues: parsed.error.issues.slice(0, 5) })
    return await postAction(sql, orgId, actor, parsed.data, req, res)
  } catch (e) {
    return sendError(res, e)
  }
}

// ─── GET ────────────────────────────────────────────────────────────────────

async function getView(sql: Sql, orgId: string, a: Actor, view: string, req: VercelRequest, res: VercelResponse) {
  const id = String(req.query.id || '')
  const needId = () => { if (!uuid.safeParse(id).success) throw new ReportError(400, 'invalid', 'id required') }

  if (view === 'list') return res.status(200).json(await listView(sql, orgId, a))
  if (view === 'people') {
    if (!canSeeDrafts(a)) throw new ReportError(403, 'forbidden')
    const people = await orgPeople(sql, orgId)
    return res.status(200).json(people.map(p => ({
      id: p.id, name: p.name, email: p.email,
      canAuthor: p.permissions.includes('reports.author'),
      canReview: ['reports.author', 'reports.create', 'workflow.review', 'workflow.approve'].some(x => p.permissions.includes(x)),
      canOwn: p.permissions.includes('reports.author') || p.permissions.includes('reports.create'),
      canSign: p.permissions.includes('reports.signoff'),
    })))
  }
  if (view === 'detail') { needId(); return res.status(200).json(await detailView(sql, orgId, a, id)) }
  if (view === 'sources') {
    needId()
    const b = await loadBundle(sql, orgId, id)
    if (!canSeeDrafts(a) && !b.sections.some(s => s.owner_id === a.id)) throw new ReportError(403, 'forbidden')
    const sources = await loadSources(sql, orgId, await periodsOfYear(sql, orgId, b.report.period_year))
    const sectionKey = String(req.query.section_key || '')
    const outline = OUTLINE_TEMPLATES[b.report.template].sections.find(s => s.key === sectionKey)
    return res.status(200).json([...sources.values()].map(s => ({
      assignmentId: s.assignmentId, frameworkId: s.frameworkId, code: s.code, lineItem: s.lineItem, lineItemZh: s.lineItemZh,
      entityName: s.entityName, status: s.status, unit: s.approval?.unit ?? s.unit, value: s.approval?.valueText ?? s.value,
      approved: !!s.approval, approvalId: s.approval?.approvalId ?? null, approvedAt: s.approval?.approvedAt ?? null,
      approvedByName: s.approval?.approvedByName ?? null, suggested: outline ? feedsSection(outline, s.code) : false,
    })))
  }
  if (view === 'preview') {
    needId()
    const b = await loadBundle(sql, orgId, id)
    if (!canSeeDrafts(a) && !b.sections.some(s => s.owner_id === a.id)) throw new ReportError(403, 'forbidden')
    const content = await buildContent(sql, orgId, b.report, b.sections, b.citations)
    return res.status(200).json({ content, readingHash: readingHashOf(content), citations: b.citations.map(c => ({ id: c.id, status: c.status })) })
  }
  if (view === 'version' || view === 'version-pdf') {
    needId()
    const b = await loadBundle(sql, orgId, id)
    if (!visibleTo(b.report, a)) throw new ReportError(404, 'not_found')
    const v = b.versions.find(x => x.id === String(req.query.version_id || ''))
    if (!v) throw new ReportError(404, 'not_found', 'Version not found')
    if (view === 'version') {
      return res.status(200).json({ id: v.id, label: labelOf(v), state: v.state, contentHash: v.content_hash, recomputedHash: contentHashOf(v.snapshot), content: v.snapshot })
    }
    const { candidatePdf } = await import('../_reportPublish.js')
    const out = await candidatePdf(sql, orgId, b, v, originOf(req))
    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader('Content-Disposition', contentDisposition(out.filename, 'inline'))
    res.setHeader('X-Content-Hash', v.content_hash)
    return res.status(200).end(out.bytes)
  }
  if (view === 'artifacts') {
    const rows = await sql`
      SELECT ra.id, ra.report_id, ra.report_version_id, ra.period_id, ra.framework_id, ra.version, ra.pdf_sha256, ra.pdf_size,
             ra.content_sha256, ra.is_draft, ra.verification_token, ra.published_at, ra.anchored_at,
             COALESCE(ra.locale, ra.metadata->>'locale') AS locale, ra.metadata->>'label' AS label,
             u.name AS published_by_name, rp.year AS period_year, r.title AS report_title
      FROM report_artifacts ra
      LEFT JOIN users u ON u.id = ra.published_by
      LEFT JOIN reporting_periods rp ON rp.id = ra.period_id
      LEFT JOIN reports r ON r.id = ra.report_id
      WHERE ra.org_id = ${orgId}
      ORDER BY ra.published_at DESC
      LIMIT 100
    `
    return res.status(200).json(rows)
  }
  if (view === 'artifact-pdf' || view === 'artifact-docx') {
    needId()
    if (view === 'artifact-pdf') {
      const rows = await sql`
        SELECT ra.pdf_content, ra.pdf_sha256, ra.verification_token, ra.framework_id, r.title, ra.metadata->>'label' AS label
        FROM report_artifacts ra LEFT JOIN reports r ON r.id = ra.report_id
        WHERE ra.id = ${id} AND ra.org_id = ${orgId}
      ` as Array<{ pdf_content: Buffer; pdf_sha256: string; verification_token: string; framework_id: string; title: string | null; label: string | null }>
      if (rows.length === 0) throw new ReportError(404, 'not_found', 'Report not found')
      const r = rows[0]
      res.setHeader('Content-Type', 'application/pdf')
      res.setHeader('Content-Disposition', contentDisposition(r.title ? `${r.title}-${r.label ?? ''}.pdf` : `report-${r.framework_id}-${r.verification_token}.pdf`, 'attachment'))
      res.setHeader('X-Report-Sha256', r.pdf_sha256)
      return res.status(200).end(Buffer.from(r.pdf_content))
    }
    const { generateDocx } = await import('../_reportDocx.js')
    try {
      const out = await generateDocx({ orgId, reportArtifactId: id })
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')
      res.setHeader('Content-Disposition', contentDisposition(out.filenameUtf8 || out.filename))
      res.setHeader('X-Report-Sha256', out.sha256)
      return res.status(200).end(out.bytes)
    } catch (e) {
      if (e instanceof Error && e.message === 'Report artifact not found') throw new ReportError(404, 'not_found')
      if (e instanceof Error && e.name === 'ReportSnapshotMissingError') throw new ReportError(409, 'snapshot_missing', e.message)
      throw e
    }
  }
  if (view === 'impact') {
    const assignmentId = String(req.query.assignment_id || '')
    if (!uuid.safeParse(assignmentId).success) throw new ReportError(400, 'invalid', 'assignment_id required')
    const rows = await sql`
      SELECT DISTINCT r.id AS report_id, r.title AS report_title, r.state AS report_state,
             s.id AS section_id, s.number AS section_number, s.title AS section_title
      FROM report_citations c
      JOIN report_sections s ON s.id = c.section_id
      JOIN reports r ON r.id = c.report_id
      WHERE c.org_id = ${orgId} AND c.assignment_id = ${assignmentId}
      ORDER BY r.title, s.number
    ` as Array<Record<string, string>>
    return res.status(200).json({ citations: rows.map(x => ({ reportId: x.report_id, reportTitle: x.report_title, reportState: x.report_state, sectionId: x.section_id, sectionNumber: x.section_number, sectionTitle: x.section_title })) })
  }
  if (view === 'history') {
    needId()
    const b = await loadBundle(sql, orgId, id)
    if (!visibleTo(b.report, a)) throw new ReportError(404, 'not_found')
    const rows = await sql`
      SELECT al.id, al.action, al.details, al.created_at, u.name AS actor_name
      FROM audit_log al LEFT JOIN users u ON u.id = al.user_id
      WHERE al.org_id = ${orgId} AND al.resource_type = 'report' AND al.resource_id = ${id}
        AND al.action <> 'report.section_saved'
      ORDER BY al.created_at DESC
      LIMIT 200
    `
    return res.status(200).json(rows)
  }
  throw new ReportError(400, 'unknown_view', 'Unknown view')
}

async function listView(sql: Sql, orgId: string, a: Actor) {
  const rows = await sql`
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
  ` as Array<Record<string, unknown>>
  const periods = canSeeDrafts(a) ? await sql`
    SELECT rp.id, rp.year, rp.framework_id, rp.label, rp.status,
           EXISTS (SELECT 1 FROM reports r WHERE r.period_id = rp.id) AS has_report
    FROM reporting_periods rp WHERE rp.org_id = ${orgId} ORDER BY rp.year DESC, rp.framework_id
  ` : []
  const country = (await sql`SELECT country FROM organisations WHERE id = ${orgId}` as Array<{ country: string | null }>)[0]?.country ?? null
  const reports = rows
    .filter(r => visibleTo({ state: r.state, signatory_ids: (r.signatory_ids as string[]) ?? [] } as never, a))
    .map(r => {
      const signatories = (r.signatory_ids as string[]) ?? []
      return {
        id: r.id, title: r.title, state: r.state, periodId: r.period_id, frameworkId: r.framework_id, language: r.language, year: r.year,
        ownerId: r.owner_id, ownerName: r.owner_name, updatedAt: r.updated_at, nextDue: r.next_due ?? null,
        sections: { total: r.total, final: r.final, inReview: r.in_review, mine: r.mine, stale: r.stale },
        currentVersion: r.version_id ? {
          id: r.version_id, state: r.version_state, contentHash: r.content_hash,
          label: r.version_state === 'candidate' ? versionLabel(r.major as number, r.minor as number, r.rc as number) : versionLabel(r.major as number, r.minor as number, null),
        } : null,
        isSignatory: signatories.includes(a.id),
        awaitingMySignature: signatories.includes(a.id) && r.state === 'pending_signoff' && r.version_state === 'candidate' && !r.i_signed,
      }
    })
  return {
    reports,
    periods,
    template: templateForMarket(country),
    outline: OUTLINE_TEMPLATES[templateForMarket(country)].sections.map(s => ({ key: s.key, number: s.number, chapter: s.chapter, title: s.title, mandatory: s.mandatory })),
    can: { create: a.permissions.has('reports.create') },
  }
}

async function detailView(sql: Sql, orgId: string, a: Actor, id: string) {
  const b = await loadBundle(sql, orgId, id)
  if (!visibleTo(b.report, a)) throw new ReportError(404, 'not_found', 'Report not found')
  const drafts = canSeeDrafts(a) || b.sections.some(s => s.owner_id === a.id || s.reviewer_id === a.id)
  const people = await orgPeople(sql, orgId)
  const nameOf = (uid: string) => people.find(p => p.id === uid)?.name ?? null
  const gates = await reportGates(sql, orgId, b, a)
  const artifact = await sql`
    SELECT id, verification_token, pdf_sha256, published_at FROM report_artifacts
    WHERE report_id = ${b.report.id} ORDER BY published_at DESC LIMIT 1
  ` as Array<{ id: string; verification_token: string; pdf_sha256: string; published_at: string }>
  const r = b.report
  return {
    report: {
      id: r.id, title: r.title, state: r.state, language: r.language, template: r.template, frameworkId: r.framework_id,
      periodId: r.period_id, year: r.period_year, ownerId: r.owner_id, ownerName: r.owner_name,
      signatories: r.signatory_ids.map(uid => ({ id: uid, name: nameOf(uid) })), annualReportDate: r.annual_report_date,
      revision: r.revision, createdAt: r.created_at, updatedAt: r.updated_at,
    },
    me: {
      id: a.id, canManage: canManage(r, a), canSeeDrafts: drafts, isSignatory: r.signatory_ids.includes(a.id) && a.permissions.has('reports.signoff'),
      canPublish: a.permissions.has('reports.publish') && canManage(r, a),
    },
    sections: b.sections.map(s => {
      const facts = sectionFacts(s, b.citations)
      const lockActive = !!(s.lock_user_id && s.lock_expires_at && new Date(s.lock_expires_at) > new Date())
      return {
        id: s.id, key: s.template_key, number: s.number, chapter: s.chapter, title: s.title, mandatory: s.mandatory,
        ownerId: s.owner_id, ownerName: s.owner_name, reviewerId: s.reviewer_id, reviewerName: s.reviewer_name, dueDate: s.due_date,
        status: s.status, stale: s.stale, revision: s.revision, returnNote: s.return_note,
        submittedBy: s.submitted_by, finalisedByName: s.finalised_by_name, finalisedAt: s.finalised_at,
        body: drafts ? s.body : null,
        lock: lockActive ? { userId: s.lock_user_id, userName: s.lock_user_name, until: s.lock_expires_at } : null,
        citations: { total: facts.citations.length, pending: facts.citations.filter(c => c.status === 'unapproved' || c.status === 'available').length, stale: facts.citations.filter(c => isStale(c.status)).length },
        can: {
          edit: canEditSection(r, s, a) && sectionEditable(r.state, s.status),
          submit: canEditSection(r, s, a) && s.status === 'drafting' && (r.state === 'drafting' || r.state === 'in_review'),
          review: canReviewSection(r, s, a) && s.status === 'in_review' && (r.state === 'drafting' || r.state === 'in_review'),
          reopen: (canReviewSection(r, s, a) || canManage(r, a)) && (s.status === 'final' || s.status === 'in_review') && (r.state === 'drafting' || r.state === 'in_review'),
          assign: canManage(r, a) && (r.state === 'drafting' || r.state === 'in_review'),
          accept: canEditSection(r, s, a) && s.status !== 'final' && (r.state === 'drafting' || r.state === 'in_review'),
        },
        gates: { submit: canSubmitSection(facts), finalise: canFinaliseSection(facts, a.id) },
      }
    }),
    citations: drafts ? b.citations.map(c => ({
      id: c.id, sectionId: c.section_id, assignmentId: c.assignment_id, label: c.label, code: c.code, value: c.value, unit: c.unit,
      approvedAt: c.approved_at, approvedByName: c.approved_by_name, approvalId: c.approval_id, status: c.status, current: c.current,
    })) : [],
    versions: b.versions.map(v => ({
      id: v.id, label: labelOf(v), candidateLabel: versionLabel(v.major, v.minor, v.rc), state: v.state, contentHash: v.content_hash,
      frozenAt: v.frozen_at, frozenBy: v.frozen_by, frozenByName: v.frozen_by_name, withdrawnAt: v.withdrawn_at, withdrawReason: v.withdraw_reason,
      board: v.board_meeting_date ? { meetingDate: v.board_meeting_date, resolutionNo: v.board_resolution_no, session: v.board_session } : null,
      lockedAt: v.locked_at, publishedAt: v.published_at,
      signatures: b.signatures.filter(s => s.version_id === v.id).map(s => ({ signerId: s.signer_id, signerName: s.signer_name, signedAt: s.signed_at, voided: !!s.voided_at, contentHash: s.content_hash })),
    })),
    gates: {
      ...gates,
      requiredReaders: gates.requiredReaders.map(uid => ({ id: uid, name: nameOf(uid), read: b.receipts.some(x => x.user_id === uid && x.content_hash === gates.readingHash) })),
      iHaveRead: b.receipts.some(x => x.user_id === a.id && x.content_hash === gates.readingHash),
    },
    artifact: artifact[0] ? { id: artifact[0].id, verificationToken: artifact[0].verification_token, pdfSha256: artifact[0].pdf_sha256, publishedAt: artifact[0].published_at } : null,
  }
}

// ─── POST ───────────────────────────────────────────────────────────────────

type Action = z.infer<typeof actionSchema>

async function postAction(sql: Sql, orgId: string, a: Actor, body: Action, req: VercelRequest, res: VercelResponse) {
  switch (body.action) {
    case 'create': {
      const out = await createReport(sql, orgId, a, {
        periodId: body.period_id, ownerId: body.owner_id, signatoryIds: body.signatory_ids, sectionKeys: body.section_keys,
        annualReportDate: body.annual_report_date ?? null, language: body.language ?? null,
      })
      return res.status(201).json(out)
    }
    case 'update-settings':
      await updateSettings(sql, orgId, a, { reportId: body.id, ownerId: body.owner_id, signatoryIds: body.signatory_ids, annualReportDate: body.annual_report_date })
      return res.status(200).json({ ok: true })
    case 'assign-section':
      await assignSection(sql, orgId, a, { sectionId: body.section_id, ownerId: body.owner_id, reviewerId: body.reviewer_id, dueDate: body.due_date })
      return res.status(200).json({ ok: true })
    case 'acquire-lock':
      return res.status(200).json(await acquireLock(sql, orgId, a, body.section_id))
    case 'release-lock':
      await releaseLock(sql, orgId, a, body.section_id)
      return res.status(200).json({ ok: true })
    case 'save-section': {
      if (JSON.stringify(body.blocks).length > 400_000) throw new ReportError(413, 'too_large', 'Section is too long')
      const out = await saveSection(sql, orgId, a, {
        sectionId: body.section_id, baseRevision: body.base_revision, blocks: body.blocks,
        newCitations: body.new_citations.map(c => ({ id: c.id, assignmentId: c.assignment_id })),
      })
      return res.status(200).json(out)
    }
    case 'accept-value':
      await acceptValue(sql, orgId, a, body.citation_id)
      return res.status(200).json({ ok: true })
    case 'submit-section':
      await submitSection(sql, orgId, a, body.section_id)
      return res.status(200).json({ ok: true })
    case 'return-section':
      await returnSection(sql, orgId, a, body.section_id, body.note)
      return res.status(200).json({ ok: true })
    case 'finalise-section':
      await finaliseSection(sql, orgId, a, body.section_id)
      return res.status(200).json({ ok: true })
    case 'reopen-section':
      await reopenSection(sql, orgId, a, body.section_id, body.reason)
      return res.status(200).json({ ok: true })
    case 'start-read-through':
      await startReadThrough(sql, orgId, a, body.id)
      return res.status(200).json({ ok: true })
    case 'return-to-drafting':
      await returnToDrafting(sql, orgId, a, body.id, body.note)
      return res.status(200).json({ ok: true })
    case 'mark-read':
      await markRead(sql, orgId, a, body.id, body.reading_hash)
      return res.status(200).json({ ok: true })
    case 'freeze':
      return res.status(201).json(await freeze(sql, orgId, a, body.id))
    case 'withdraw':
      await withdraw(sql, orgId, a, body.id, body.reason)
      return res.status(200).json({ ok: true })
    case 'sign':
      await sign(sql, orgId, a, body.id, body.version_id, body.content_hash, body.comment ?? null)
      return res.status(201).json({ ok: true })
    case 'record-resolution':
      await recordResolution(sql, orgId, a, { reportId: body.id, versionId: body.version_id, meetingDate: body.meeting_date, resolutionNo: body.resolution_no, session: body.session ?? null })
      return res.status(200).json({ ok: true })
    case 'lock':
      return res.status(200).json(await lock(sql, orgId, a, body.id))
    case 'publish': {
      const who = await sql`SELECT name FROM users WHERE id = ${a.id}` as Array<{ name: string }>
      const { publish } = await import('../_reportPublish.js')
      return res.status(201).json(await publish(sql, orgId, a, body.id, originOf(req, body.base_url), who[0]?.name ?? a.email))
    }
    case 'create-share-link': {
      if (!a.permissions.has('reports.publish')) throw new ReportError(403, 'forbidden')
      const owned = await sql`SELECT id FROM report_artifacts WHERE id = ${body.artifact_id} AND org_id = ${orgId}` as unknown[]
      if (owned.length === 0) throw new ReportError(404, 'not_found')
      const tokenStr = crypto.randomBytes(24).toString('base64url')
      const passwordHash = body.password ? await (await import('bcryptjs')).default.hash(body.password, 10) : null
      const expiresAt = body.expires_in_days ? new Date(Date.now() + body.expires_in_days * 86_400_000).toISOString() : null
      const rows = await (sql as unknown as { transaction: (q: unknown[]) => Promise<unknown[][]> }).transaction([
        sql`INSERT INTO report_share_links (org_id, report_id, token, expires_at, password_hash, created_by)
            VALUES (${orgId}, ${body.artifact_id}, ${tokenStr}, ${expiresAt}, ${passwordHash}, ${a.id})
            RETURNING id, token, expires_at, created_at`,
        sql`INSERT INTO audit_log (org_id, user_id, action, resource_type, resource_id, details, ip_address)
            VALUES (${orgId}, ${a.id}, 'report.share_link_created', 'report_artifact', ${body.artifact_id},
                    ${JSON.stringify({ expires_at: expiresAt, password_protected: !!passwordHash })}::jsonb, ${a.ip})`,
      ])
      const link = rows[0][0] as { id: string; token: string; expires_at: string | null; created_at: string }
      return res.status(201).json({ ...link, url: `/public/report/${link.token}` })
    }
    case 'revoke-share-link': {
      if (!a.permissions.has('reports.publish')) throw new ReportError(403, 'forbidden')
      const rows = await sql`UPDATE report_share_links SET is_active = false WHERE id = ${body.id} AND org_id = ${orgId} RETURNING report_id` as Array<{ report_id: string }>
      if (rows.length === 0) throw new ReportError(404, 'not_found')
      await sql`INSERT INTO audit_log (org_id, user_id, action, resource_type, resource_id, details, ip_address)
                VALUES (${orgId}, ${a.id}, 'report.share_link_revoked', 'report_artifact', ${rows[0].report_id}, ${JSON.stringify({ link_id: body.id })}::jsonb, ${a.ip})`
      return res.status(200).json({ ok: true })
    }
  }
}

// ─── Public views ───────────────────────────────────────────────────────────

interface ArtifactRow {
  id: string; org_id: string; report_id: string | null; report_version_id: string | null; pdf_content: Buffer; pdf_sha256: string
  pdf_size: number; content_sha256: string | null; version: number; framework_id: string; published_at: string; locale: string | null
  anchor_tip_hash: string | null; anchored_at: string | null; anchor_calendar_url: string | null; org_name: string; published_by_name: string | null
  period_year: number | null; snapshot: Record<string, unknown> | null; label: string | null
  org_country: string | null; org_region: string | null
}

/** Which public footer applies (ICP / 公安备案 only for mainland organisations). */
const marketOf = (country: string | null, region: string | null): 'cn' | 'global' =>
  (country ?? '').toUpperCase() === 'CN' || region === 'cn' ? 'cn' : 'global'

async function artifactByToken(sql: Sql, verificationToken: string): Promise<ArtifactRow | null> {
  const rows = await sql`
    SELECT ra.id, ra.org_id, ra.report_id, ra.report_version_id, ra.pdf_content, ra.pdf_sha256, ra.pdf_size, ra.content_sha256,
           ra.version, ra.framework_id, ra.published_at, COALESCE(ra.locale, ra.metadata->>'locale') AS locale,
           ra.anchor_tip_hash, ra.anchored_at, ra.anchor_calendar_url, o.name AS org_name, u.name AS published_by_name,
           rp.year AS period_year, ra.snapshot, ra.metadata->>'label' AS label,
           o.country AS org_country, to_jsonb(o)->>'region' AS org_region
    FROM report_artifacts ra
    JOIN organisations o ON o.id = ra.org_id
    LEFT JOIN users u ON u.id = ra.published_by
    LEFT JOIN reporting_periods rp ON rp.id = ra.period_id
    WHERE ra.verification_token = ${verificationToken}
    LIMIT 1
  ` as ArtifactRow[]
  return rows[0] ?? null
}

/**
 * Recompute everything a reader can check, server side. The page also gets
 * the frozen content so the browser can recompute the content hash itself.
 */
async function verifyView(sql: Sql, req: VercelRequest, res: VercelResponse) {
  const t = String(req.query.token || '')
  if (!t || t.length > 200) throw new ReportError(400, 'invalid', 'token required')
  const ra = await artifactByToken(sql, t)
  if (!ra) throw new ReportError(404, 'not_found', 'Unknown verification token')
  const pdfOk = sha256Hex(Buffer.from(ra.pdf_content)) === ra.pdf_sha256
  const checks: Array<{ key: string; ok: boolean }> = [{ key: 'pdf', ok: pdfOk }]
  let report: Record<string, unknown> | null = null
  let content: ReportContent | null = null
  if (ra.report_version_id) {
    const vRows = await sql`
      SELECT v.id, v.major, v.minor, v.rc, v.state, v.snapshot, v.content_hash, v.frozen_at, v.board_meeting_date,
             v.board_resolution_no, v.board_session, r.title
      FROM report_versions v JOIN reports r ON r.id = v.report_id
      WHERE v.id = ${ra.report_version_id} AND v.org_id = ${ra.org_id}
    ` as Array<{ id: string; major: number; minor: number; rc: number; state: string; snapshot: ReportContent; content_hash: string; frozen_at: string; board_meeting_date: string | Date | null; board_resolution_no: string | null; board_session: string | null; title: string }>
    const v = vRows[0]
    if (!v) {
      checks.push({ key: 'content', ok: false })
    } else {
      const recomputed = contentHashOf(v.snapshot)
      checks.push({ key: 'content', ok: recomputed === v.content_hash && v.content_hash === ra.content_sha256 })
      const sigs = await sql`
        SELECT s.content_hash, s.signed_at, s.voided_at, u.name FROM report_signatures s LEFT JOIN users u ON u.id = s.signer_id
        WHERE s.version_id = ${v.id} ORDER BY s.signed_at
      ` as Array<{ content_hash: string; signed_at: string; voided_at: string | null; name: string | null }>
      const live = sigs.filter(s => !s.voided_at)
      checks.push({ key: 'signatures', ok: live.length > 0 && live.every(s => s.content_hash === v.content_hash) })
      checks.push({ key: 'board', ok: !!v.board_meeting_date && !!v.board_resolution_no })
      content = v.snapshot
      report = {
        title: v.title,
        label: versionLabel(v.major, v.minor, null),
        candidateLabel: versionLabel(v.major, v.minor, v.rc),
        state: v.state,
        contentHash: v.content_hash,
        recomputedHash: recomputed,
        frozenAt: new Date(v.frozen_at).toISOString(),
        board: v.board_meeting_date ? { meetingDate: dateOnly(v.board_meeting_date)!, resolutionNo: v.board_resolution_no, session: v.board_session } : null,
        signatures: live.map(s => ({ name: s.name, signedAt: new Date(s.signed_at).toISOString(), contentHash: s.content_hash })),
      }
    }
  }
  return res.status(200).json({
    verified: checks.every(c => c.ok),
    checks,
    organisation: ra.org_name,
    market: marketOf(ra.org_country, ra.org_region),
    framework: ra.framework_id,
    year: ra.period_year,
    locale: ra.locale,
    published: { at: ra.published_at, by: ra.published_by_name, version: ra.version },
    pdf: { sha256: ra.pdf_sha256, size: ra.pdf_size },
    anchor: ra.anchor_tip_hash ? { tipHash: ra.anchor_tip_hash, calendar: ra.anchor_calendar_url, anchoredAt: ra.anchored_at } : null,
    report,
    content,
  })
}

async function publicView(sql: Sql, req: VercelRequest, res: VercelResponse) {
  const t = String(req.query.token || '')
  if (!t || t.length > 200) throw new ReportError(400, 'invalid', 'token required')
  const links = await sql`
    SELECT id, org_id, report_id AS artifact_id, expires_at, password_hash, is_active, view_count
    FROM report_share_links WHERE token = ${t} LIMIT 1
  ` as Array<{ id: string; org_id: string; artifact_id: string | null; expires_at: string | null; password_hash: string | null; is_active: boolean; view_count: number }>
  const link = links[0]
  if (!link) throw new ReportError(404, 'not_found', 'Invalid link')
  if (!link.is_active) throw new ReportError(410, 'revoked', 'This link has been revoked')
  if (link.expires_at && new Date(link.expires_at).getTime() < Date.now()) throw new ReportError(410, 'expired', 'This link has expired')
  if (link.password_hash) {
    const okRate = await checkRateLimit(req, res, { key: `share:${t.slice(0, 40)}:${clientIp(req)}`, windowSeconds: 60, max: 20, failClosed: true })
    if (!okRate) return
    const hdr = req.headers['x-share-password']
    const provided = String((Array.isArray(hdr) ? hdr[0] : hdr) || '')
    if (!provided) return res.status(401).json({ error: 'Password required', code: 'password_required', password_required: true })
    const ok = await (await import('bcryptjs')).default.compare(provided, link.password_hash)
    if (!ok) return res.status(401).json({ error: 'Invalid password', code: 'password_invalid', password_required: true })
  }
  if (!link.artifact_id) throw new ReportError(404, 'not_found')
  const rows = await sql`
    SELECT ra.id, ra.verification_token, ra.pdf_sha256, ra.content_sha256, ra.published_at, ra.snapshot, ra.framework_id,
           COALESCE(ra.locale, ra.metadata->>'locale') AS locale, o.name AS org_name, u.name AS published_by_name,
           o.country AS org_country, to_jsonb(o)->>'region' AS org_region
    FROM report_artifacts ra JOIN organisations o ON o.id = ra.org_id LEFT JOIN users u ON u.id = ra.published_by
    WHERE ra.id = ${link.artifact_id} AND ra.org_id = ${link.org_id} AND ra.is_draft = false
  ` as Array<{ id: string; verification_token: string; pdf_sha256: string; content_sha256: string | null; published_at: string; snapshot: Record<string, unknown> | null; framework_id: string; locale: string | null; org_name: string; published_by_name: string | null; org_country: string | null; org_region: string | null }>
  const ra = rows[0]
  if (!ra) throw new ReportError(404, 'not_found', 'Report no longer published')
  await sql`UPDATE report_share_links SET view_count = view_count + 1 WHERE id = ${link.id}`
  const snap = (ra.snapshot ?? {}) as { sections?: unknown; metrics?: unknown; narratives?: unknown; framework?: { reportTitle?: string }; period?: { year?: number; label?: string }; signoff?: unknown; contentIndex?: unknown }
  return res.status(200).json({
    ok: true,
    passwordProtected: !!link.password_hash,
    market: marketOf(ra.org_country, ra.org_region),
    report: {
      organisation: ra.org_name,
      title: snap.framework?.reportTitle ?? null,
      period: snap.period ?? null,
      locale: ra.locale,
      publishedAt: ra.published_at,
      publishedBy: ra.published_by_name,
      verificationToken: ra.verification_token,
      pdfSha256: ra.pdf_sha256,
      contentHash: ra.content_sha256,
      snapshotAvailable: !!ra.snapshot,
      sections: snap.sections ?? null,
      metrics: snap.metrics ?? [],
      narratives: snap.narratives ?? [],
      signoff: snap.signoff ?? null,
    },
  })
}

