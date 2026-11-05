import type { VercelRequest, VercelResponse } from '@vercel/node'
import * as crypto from 'crypto'
import { getDb } from './_db.js'
import { verifyToken, cors, requirePermission } from './_auth.js'
import { z } from 'zod'

// ── Per-action input schemas. Catch obviously malformed bodies before they
//    reach SQL. We only validate field shape — semantic checks remain inline.
// z.guid(): any 8-4-4-4-12 hex id. z.string().uuid() (zod 4) is RFC-strict and
// rejected the fixed demo-seed ids (…-00000000e001) with a 400. Ownership is
// enforced separately (api/_ownership.ts), not by id shape.
const uuid = z.guid()
const emailStr = z.string().email().max(320)
const entityActionSchema = z.object({
  id: uuid.optional(),
  parent_id: uuid.nullable().optional(),
  type: z.string().min(1).max(100).optional(),
  name: z.string().min(1).max(300).optional(),
  code: z.string().max(100).nullable().optional(),
  country: z.string().max(120).nullable().optional(),
  equity: z.number().min(0).max(100).nullable().optional(),
  industry: z.string().max(200).nullable().optional(),
  included_from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
})
const memberActionSchema = z.object({
  id: uuid.optional(),
  entity_id: uuid.optional(),
  email: emailStr.optional(),
  name: z.string().min(1).max(200).optional(),
  role: z.string().min(1).max(80).optional(),
  user_id: uuid.nullable().optional(),
})
import { appendChainRecord } from './_hashChain.js'
import { notify } from './_notify.js'
import { audit, auditIp } from './_audit.js'
import type { AssignmentLike, HistoricalPoint, Anomaly } from './_anomalies.js'
import { resolveRequestLocale } from './_orgSettings.js'
import { syncPeriodReportingYearSafe } from './_periodYear.js'
import { ensureOwned, wouldCreateCycle } from './_ownership.js'
import * as collection from './_collection.js'
import { checkRoleGrant } from './_grants.js'
import { setUserRole } from './_roles.js'
import { ENTITY_PARENT_TYPES } from '../shared/org/identifiers.js'

/**
 * GET view → permission. Views not listed need `dashboard.view` (held by every
 * system role). verifyToken already refused deactivated users.
 */
const VIEW_PERMISSIONS: Record<string, string> = {
  'assignments': 'workflow.view',
  'content-index': 'reports.view',
  'framework-progress': 'reports.view',
  'assurance-requests': 'reports.view',
  'assurance-upload-link': 'reports.publish',
  'historical-reference': 'data.view',
  'anomaly-scan': 'analytics.view',
}

/**
 * The anomaly engine is heavy. Static-importing them at the top of this file
 * causes Vercel cold-starts to occasionally crash with FUNCTION_INVOCATION_FAILED
 * — the imports are loaded eagerly even on lightweight GET ?view=entities
 * requests that don't need them. We dynamic-import on demand instead.
 */
async function loadAnomalies() {
  return import('./_anomalies.js')
}

/** Light-weight uuid v4 — replicates _reportGenerator.generateVerificationToken
 *  without dragging in the @react-pdf/renderer dependency. */
function generateVerificationToken(): string {
  return crypto.randomUUID()
}

/**
 * /api/org — single dispatcher for the org tree, membership, and question
 * assignments. Kept as one handler to stay under the Vercel Hobby 12-function
 * limit; internal routing is by ?view= (GET) or body.action (POST).
 *
 * Views (GET):
 *   ?view=entities          → all org entities in the caller's org
 *   ?view=members           → all members
 *   ?view=assignments       → all question_assignments in the caller's org
 *   ?view=my-assignments    → assignments where assignee_email = caller
 *   ?view=questions         → GRI questionnaire items (from Nexus table)
 *
 * Actions (POST):
 *   { action: 'add-entity',     ... }
 *   { action: 'update-entity',  id, patch }
 *   { action: 'remove-entity',  id }
 *   { action: 'add-member',     ... }
 *   { action: 'remove-member',  id }
 *   { action: 'add-assignment', ... }
 *   { action: 'update-assignment', id, patch }
 *   { action: 'remove-assignment', id }
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  cors(res, req)
  if (req.method === 'OPTIONS') return res.status(204).end()

  const sql = getDb()

  // ─── Public (unauthenticated) endpoints ──────────────────────
  // Report verification, public links and every report output live in
  // api/reports/index.ts (frozen versions only).

  // Auditor assurance-upload path uses a one-shot upload_token, not a JWT.
  // Keeps the external auditor out of our user table.
  const publicAction = req.method === 'POST' ? String(req.body?.action || '') : ''
  if (publicAction === 'submit-assurance-statement') {
    try {
      const { upload_token, auditor_firm, signed_by, opinion_type, isae_reference, notes, statement_pdf_b64 } = req.body ?? {}
      if (!upload_token) return res.status(400).json({ error: 'upload_token required' })
      if (!signed_by) return res.status(400).json({ error: 'signed_by required' })
      const validOpinion = opinion_type === 'reasonable' || opinion_type === 'limited'
      if (!validOpinion) return res.status(400).json({ error: 'opinion_type must be "limited" or "reasonable"' })
      const arRows = await sql`
        SELECT id, org_id, period_id, status FROM assurance_requests WHERE upload_token = ${upload_token}
      ` as Array<{ id: string; org_id: string; period_id: string; status: string }>
      if (arRows.length === 0) return res.status(404).json({ error: 'Invalid or expired upload token' })
      const ar = arRows[0]
      if (ar.status === 'signed') return res.status(409).json({ error: 'This assurance request has already been signed' })
      if (ar.status === 'withdrawn') return res.status(409).json({ error: 'This assurance request was withdrawn' })

      let pdfBytes: Buffer | null = null
      let pdfSha: string | null = null
      if (statement_pdf_b64) {
        pdfBytes = Buffer.from(statement_pdf_b64, 'base64')
        pdfSha = crypto.createHash('sha256').update(pdfBytes).digest('hex')
      }

      await sql`
        UPDATE assurance_requests SET
          auditor_firm = COALESCE(${auditor_firm || null}, auditor_firm),
          signed_by = ${signed_by},
          signed_at = now(),
          opinion_type = ${opinion_type},
          isae_reference = COALESCE(${isae_reference || null}, 'ISAE 3000 (Revised)'),
          notes = ${notes || null},
          statement_pdf = ${pdfBytes},
          statement_sha256 = ${pdfSha},
          status = 'signed',
          upload_token = NULL
        WHERE id = ${ar.id}
      `

      // Update any non-draft artifact pointing at this request to clear is_draft.
      await sql`
        UPDATE report_artifacts SET is_draft = false
        WHERE assurance_request_id = ${ar.id} AND org_id = ${ar.org_id}
      `

      await appendChainRecord(sql, ar.org_id, {
        record_type: 'assurance_signed',
        reference_id: ar.id,
        event_type: 'Anchored',
        facility_name: auditor_firm ?? 'assurance provider',
        metadata: { signed_by, opinion_type, isae_reference: isae_reference ?? 'ISAE 3000 (Revised)' },
      })

      return res.status(200).json({ ok: true })
    } catch (e) {
      return res.status(500).json({ error: e instanceof Error ? e.message : 'Upload failed' })
    }
  }

  // ─── Authenticated endpoints ─────────────────────────────────
  const token = await verifyToken(req)
  if (!token) return res.status(401).json({ error: 'Unauthorized' })

  const orgId = token.org

  try {
    if (req.method === 'GET') {
      const view = String(req.query.view || '')
      const viewGate = await requirePermission(req, res, VIEW_PERMISSIONS[view] ?? 'dashboard.view')
      if (!viewGate) return
      if (view === 'disclosure-standard') {
        // One row per disclosure (gri_code, line_item) with its canonical definition,
        // calc method, cadence, and ownership chain. Used by the Data Standard page.
        // *_zh columns are read via to_jsonb(row) → NULL when the column is absent.
        const frameworkId = req.query.framework_id ? String(req.query.framework_id) : null
        const rows = frameworkId
          ? await sql`
              SELECT gri_code, line_item,
                MIN(to_jsonb(questionnaire_item) ->> 'line_item_zh') AS line_item_zh,
                MIN(section) AS section,
                MIN(subsection) AS subsection,
                MIN(to_jsonb(questionnaire_item) ->> 'section_zh') AS section_zh,
                MIN(to_jsonb(questionnaire_item) ->> 'subsection_zh') AS subsection_zh,
                MIN(unit) AS unit,
                MIN(framework_id) AS framework_id,
                MIN(definition) AS definition,
                MIN(calc_method) AS calc_method,
                MIN(cadence) AS cadence,
                MIN(data_owner_role) AS data_owner_role,
                MIN(reviewer_role) AS reviewer_role,
                MIN(approver_role) AS approver_role,
                COUNT(*)::int AS cells
              FROM questionnaire_item
              WHERE framework_id = ${frameworkId}
              GROUP BY gri_code, line_item
              ORDER BY MIN(section), gri_code, line_item
            `
          : await sql`
              SELECT gri_code, line_item,
                MIN(to_jsonb(questionnaire_item) ->> 'line_item_zh') AS line_item_zh,
                MIN(section) AS section,
                MIN(subsection) AS subsection,
                MIN(to_jsonb(questionnaire_item) ->> 'section_zh') AS section_zh,
                MIN(to_jsonb(questionnaire_item) ->> 'subsection_zh') AS subsection_zh,
                MIN(unit) AS unit,
                MIN(framework_id) AS framework_id,
                MIN(definition) AS definition,
                MIN(calc_method) AS calc_method,
                MIN(cadence) AS cadence,
                MIN(data_owner_role) AS data_owner_role,
                MIN(reviewer_role) AS reviewer_role,
                MIN(approver_role) AS approver_role,
                COUNT(*)::int AS cells
              FROM questionnaire_item
              GROUP BY gri_code, line_item
              ORDER BY MIN(framework_id), MIN(section), gri_code, line_item
            `
        return res.status(200).json(rows)
      }
      if (view === 'saved-views') {
        // List the user's private saved views + any org-shared views for this page.
        const page = String(req.query.page || '')
        if (!page) return res.status(400).json({ error: 'page required' })
        const rows = await sql`
          SELECT id, page, name, filters, is_default, is_shared, user_id, created_at, updated_at
          FROM saved_views
          WHERE org_id = ${orgId}
            AND page = ${page}
            AND (user_id = ${token.sub} OR is_shared = true)
          ORDER BY is_default DESC, name ASC
        ` as Array<{ id: string; page: string; name: string; filters: unknown; is_default: boolean; is_shared: boolean; user_id: string; created_at: string; updated_at: string }>
        return res.status(200).json(rows.map(r => ({
          ...r,
          owned_by_me: r.user_id === token.sub,
        })))
      }
      if (view === 'tenant-brand') {
        const rows = await sql`
          SELECT name, legal_name, thai_name, country, primary_color, secondary_color,
                 logo_mark, industry, headquarters, website
          FROM organisations WHERE id = ${orgId}
        `
        return res.status(200).json(rows[0] ?? null)
      }
      if (view === 'entities') {
        const rows = await sql`
          SELECT id, parent_id, type, name, code, country, equity, industry, included_from::text AS included_from, created_at
          FROM org_entities WHERE org_id = ${orgId}
          ORDER BY created_at ASC
        `
        return res.status(200).json(rows)
      }
      if (view === 'members') {
        const rows = await sql`
          SELECT id, user_id, entity_id, email, name, role, created_at
          FROM org_members WHERE org_id = ${orgId}
          ORDER BY created_at ASC
        `
        return res.status(200).json(rows)
      }
      if (view === 'assignments') {
        // Scoped to the caller's entity subtree / named roles (api/_collection.ts, M5).
        return collection.listAssignments({ req, res, sql, token })
      }
      if (view === 'my-assignments') {
        return collection.listAssignments({ req, res, sql, token }, { mine: true, overdueOnly: String(req.query.overdue ?? '') === '1' })
      }
      if (view === 'questions') {
        // The `questionnaire_item` table keeps one row per
        // (year × entity × breakdown) cell, so a naive SELECT returns
        // thousands of dupes. For anyone building a *picker* (assignments,
        // content index), we want one row per distinct (gri_code, line_item).
        // DISTINCT ON keeps the first UUID per pair so the frontend still has
        // a stable `id` to pass to add-assignment.
        // line_item_zh (Simplified Chinese wording) is read via to_jsonb(row) so it
        // is NULL — not an error — on a database where the column doesn't exist yet.
        const frameworkId = String(req.query.framework_id || 'gri')
        const rows = await sql`
          SELECT DISTINCT ON (gri_code, line_item)
                 id, section, subsection, gri_code, line_item, unit, scope_split,
                 default_workflow_role, entry_mode_default, target_fy2026, footnote_refs, reporting_scope, framework_id,
                 to_jsonb(questionnaire_item) ->> 'line_item_zh' AS line_item_zh,
                 to_jsonb(questionnaire_item) ->> 'subsection_zh' AS subsection_zh
          FROM questionnaire_item
          WHERE framework_id = ${frameworkId}
          ORDER BY gri_code, line_item, id
        `
        return res.status(200).json(rows)
      }
      if (view === 'enabled-frameworks') {
        // Returns the framework_ids this org has turned on. Source of truth for
        // which frameworks the FrameworkSelector offers.
        const rows = await sql`
          SELECT framework_id, enabled, enabled_at
          FROM org_framework_enablement
          WHERE org_id = ${orgId} AND enabled = true
          ORDER BY enabled_at ASC
        ` as Array<{ framework_id: string; enabled: boolean; enabled_at: string }>
        return res.status(200).json(rows)
      }
      if (view === 'targets') {
        const rows = await sql`
          SELECT id, framework_id, kind, label, scope_coverage,
                 baseline_year, baseline_value, baseline_unit,
                 target_year, target_reduction_pct, status, validated_by, notes,
                 created_at, updated_at
          FROM org_targets WHERE org_id = ${orgId}
          ORDER BY target_year ASC
        `
        return res.status(200).json(rows)
      }
      if (view === 'material-topics') {
        const rows = await sql`
          SELECT id, framework_id, topic_name, topic_category, linked_gri_codes,
                 impact_score, financial_score, dma_status, rationale, owner_email,
                 assessed_at, created_at
          FROM material_topics WHERE org_id = ${orgId}
          ORDER BY
            (COALESCE(impact_score,0) + COALESCE(financial_score,0)) DESC,
            topic_name ASC
        `
        return res.status(200).json(rows)
      }
      if (view === 'periods') {
        const rows = await sql`
          SELECT id, framework_id, year, label, status, start_date, end_date, submission_deadline, data_cutoff,
                 locked_at, locked_by, published_at, published_by, publish_hash, notes, created_at
          FROM reporting_periods WHERE org_id = ${orgId}
          ORDER BY year DESC
        `
        return res.status(200).json(rows)
      }
      if (view === 'comments') {
        const { assignment_id } = req.query as Record<string, string | undefined>
        if (!assignment_id) return res.status(400).json({ error: 'assignment_id required' })
        // Flat list — client builds the tree. Threaded replies are capped at
        // one level by the writer; reading is purely structural.
        const rows = await sql`
          SELECT id, assignment_id, author_user_id, author_name, author_email, body, kind,
                 parent_comment_id, mentioned_user_ids, is_request_for_review,
                 resolved_at, resolved_by, created_at
          FROM assignment_comments WHERE assignment_id = ${assignment_id}
          ORDER BY created_at ASC
        `
        return res.status(200).json(rows)
      }
      if (view === 'notifications') {
        const rows = await sql`
          SELECT id, kind, subject, body, route, related_assignment_id, read_at, created_at
          FROM notifications
          WHERE org_id = ${orgId}
            AND lower(recipient_email) = ${token.email.toLowerCase()}
          ORDER BY created_at DESC
          LIMIT 50
        `
        return res.status(200).json(rows)
      }
      if (view === 'notification-count') {
        const rows = await sql`
          SELECT COUNT(*)::int AS n FROM notifications
          WHERE org_id = ${orgId}
            AND lower(recipient_email) = ${token.email.toLowerCase()}
            AND read_at IS NULL
        ` as Array<{ n: number }>
        return res.status(200).json({ unread: rows[0]?.n ?? 0 })
      }
      if (view === 'content-index') {
        // Auto-generated GRI Content Index — one row per disclosure (gri_code, line_item).
        // The `questionnaire_item` table holds one row per cell (entity × year × breakdown),
        // so we aggregate it to a single row per disclosure before joining assignments.
        const frameworkId = String(req.query.framework_id || 'gri')
        const rows = await sql`
          WITH scope AS (
            SELECT
              gri_code,
              line_item,
              MIN(section)         AS section,
              MIN(subsection)      AS subsection,
              MIN(unit)            AS unit,
              MIN(reporting_scope) AS reporting_scope,
              MIN(to_jsonb(questionnaire_item) ->> 'line_item_zh') AS line_item_zh,
              -- section_zh / subsection_zh are read via to_jsonb(row) so this stays
              -- valid (NULL) on databases where the columns don't exist yet.
              MIN(to_jsonb(questionnaire_item) ->> 'section_zh')    AS section_zh,
              MIN(to_jsonb(questionnaire_item) ->> 'subsection_zh') AS subsection_zh,
              array_agg(id)        AS item_ids
            FROM questionnaire_item
            WHERE framework_id = ${frameworkId}
            GROUP BY gri_code, line_item
          ),
          agg AS (
            SELECT qi.gri_code, qi.line_item,
                   COUNT(qa.id)::int AS total,
                   COUNT(qa.id) FILTER (WHERE qa.status = 'approved')::int AS approved,
                   COUNT(qa.id) FILTER (WHERE qa.status IN ('submitted','reviewed'))::int AS in_review,
                   MAX(qa.response_type) AS any_response_type
            FROM question_assignments qa
            JOIN questionnaire_item qi ON qi.id = qa.questionnaire_item_id
            WHERE qa.org_id = ${orgId} AND qa.framework_id = ${frameworkId}
            GROUP BY qi.gri_code, qi.line_item
          )
          SELECT
            (s.gri_code || '|' || s.line_item) AS id,
            s.gri_code, s.line_item, s.line_item_zh, s.section, s.subsection, s.section_zh, s.subsection_zh, s.unit, s.reporting_scope,
            COALESCE(a.total, 0)     AS total,
            COALESCE(a.approved, 0)  AS approved,
            COALESCE(a.in_review, 0) AS in_review,
            CASE
              WHEN a.total IS NULL OR a.total = 0                     THEN 'omitted'
              WHEN a.approved = a.total AND a.total > 0               THEN 'fully'
              WHEN a.approved > 0 OR a.in_review > 0                  THEN 'partially'
              ELSE 'omitted'
            END AS status,
            a.any_response_type AS response_type
          FROM scope s
          LEFT JOIN agg a ON a.gri_code = s.gri_code AND a.line_item = s.line_item
          ORDER BY s.gri_code, s.line_item
        `
        return res.status(200).json(rows)
      }
      if (view === 'materiality-assessments') {
        const rows = await sql`
          SELECT id, framework_id, label, kind, status, methodology, conducted_by, conducted_on,
                 stakeholders_engaged, created_at, updated_at
          FROM materiality_assessments WHERE org_id = ${orgId}
          ORDER BY created_at DESC
        `
        return res.status(200).json(rows)
      }
      if (view === 'framework-progress') {
        // Per-framework coverage summary for dashboards.
        const rows = await sql`
          SELECT
            framework_id,
            COUNT(*)::int AS total,
            COUNT(*) FILTER (WHERE status = 'approved')::int AS approved,
            COUNT(*) FILTER (WHERE status IN ('submitted','reviewed'))::int AS in_review,
            COUNT(*) FILTER (WHERE status IN ('not_started','in_progress','rejected'))::int AS open
          FROM question_assignments
          WHERE org_id = ${orgId}
          GROUP BY framework_id
        `
        return res.status(200).json(rows)
      }
      // ─── Assurance (report artifacts and their outputs: api/reports) ──
      if (view === 'assurance-requests') {
        const period_id = req.query.period_id ? String(req.query.period_id) : null
        const rows = period_id
          ? await sql`
              SELECT id, period_id, auditor_name, auditor_email, auditor_firm,
                     opinion_type, isae_reference, signed_by, signed_at, status,
                     requested_at, upload_token IS NOT NULL AS has_upload_link,
                     statement_sha256, notes
              FROM assurance_requests WHERE org_id = ${orgId} AND period_id = ${period_id}
              ORDER BY requested_at DESC
            `
          : await sql`
              SELECT id, period_id, auditor_name, auditor_email, auditor_firm,
                     opinion_type, isae_reference, signed_by, signed_at, status,
                     requested_at, upload_token IS NOT NULL AS has_upload_link,
                     statement_sha256, notes
              FROM assurance_requests WHERE org_id = ${orgId}
              ORDER BY requested_at DESC
            `
        return res.status(200).json(rows)
      }

      // ─── Historical reference panel (for data-entry sidebar) ─────
      if (view === 'historical-reference') {
        const questionnaire_item_id = String(req.query.questionnaire_item_id || '')
        const entity_id = req.query.entity_id ? String(req.query.entity_id) : null
        if (!questionnaire_item_id) return res.status(400).json({ error: 'questionnaire_item_id required' })

        // Resolve the scope item (for the unit + line_item meta) and all siblings that share the code.
        // Historical values are per-item and may be seeded across subsidiaries; we return the row set.
        const qiMeta = await sql`
          SELECT id, gri_code, line_item, unit, section, subsection, reporting_scope, target_fy2026,
                 definition, calc_method, cadence, data_owner_role, reviewer_role, approver_role,
                 to_jsonb(questionnaire_item) ->> 'line_item_zh' AS line_item_zh
          FROM questionnaire_item WHERE id = ${questionnaire_item_id}
        ` as Array<{
          id: string; gri_code: string; line_item: string; line_item_zh: string | null; unit: string | null;
          section: string | null; subsection: string | null; reporting_scope: string | null;
          target_fy2026: number | null;
          definition: string | null; calc_method: string | null; cadence: string | null;
          data_owner_role: string | null; reviewer_role: string | null; approver_role: string | null;
        }>
        if (qiMeta.length === 0) return res.status(404).json({ error: 'questionnaire_item not found' })
        const meta = qiMeta[0]

        const history = await sql`
          SELECT year, value, source_report, confidence_score
          FROM historical_value
          WHERE questionnaire_item_id = ${questionnaire_item_id}
          ORDER BY year ASC
        ` as Array<{ year: number; value: string; source_report: string | null; confidence_score: string | null }>

        // Peer intensities — if an entity_id was supplied, look up approved values from sibling entities for the same gri_code.
        let peers: Array<{ entity_id: string; entity_name: string; value: number }> = []
        if (entity_id) {
          const peerRows = await sql`
            SELECT qa.entity_id, oe.name AS entity_name, qa.value::float AS value
            FROM question_assignments qa
            JOIN org_entities oe ON oe.id = qa.entity_id
            WHERE qa.org_id = ${orgId}
              AND qa.gri_code = ${meta.gri_code}
              AND qa.status IN ('approved','reviewed','submitted')
              AND qa.entity_id != ${entity_id}
              AND qa.value IS NOT NULL
              AND qa.response_type != 'narrative'
          ` as Array<{ entity_id: string; entity_name: string; value: number }>
          peers = peerRows
        }

        return res.status(200).json({
          meta,
          history: history.map(h => ({ year: h.year, value: Number(h.value), source_report: h.source_report, confidence_score: h.confidence_score ? Number(h.confidence_score) : null })),
          peers,
        })
      }

      // ─── Live anomaly scan — scoped to role ────────────────────────
      if (view === 'anomaly-scan') {
        const scope = String(req.query.scope || 'role')  // 'role' | 'all' | 'mine' | 'entity:<id>'
        const includeSuppressed = String(req.query.include_suppressed || '0') === '1'
        const limit = Math.min(Number(req.query.limit ?? 100), 500)

        // Resolve caller's role + accessible entities
        const meRows = await sql`SELECT email, preferred_framework_id FROM users WHERE id = ${token.sub}` as Array<{ email: string; preferred_framework_id: string | null }>
        const callerEmail = (meRows[0]?.email ?? token.email ?? '').toLowerCase()

        // Pull assignments (always scope by org). 'mine' narrows to my email.
        const assignments = scope === 'mine'
          ? await sql`
              SELECT qa.id, qa.questionnaire_item_id, qa.entity_id, oe.name AS entity_name,
                     qa.gri_code, qa.line_item, qa.unit, qa.value::float AS value,
                     qa.response_type, qa.narrative_body, qa.status, qa.evidence_ids,
                     qa.due_date, qa.last_updated
              FROM question_assignments qa
              JOIN org_entities oe ON oe.id = qa.entity_id
              WHERE qa.org_id = ${orgId}
                AND lower(qa.assignee_email) = ${callerEmail}
                AND qa.status IN ('in_progress','submitted','reviewed','approved')
              ORDER BY qa.last_updated DESC NULLS LAST
              LIMIT 400
            `
          : await sql`
              SELECT qa.id, qa.questionnaire_item_id, qa.entity_id, oe.name AS entity_name,
                     qa.gri_code, qa.line_item, qa.unit, qa.value::float AS value,
                     qa.response_type, qa.narrative_body, qa.status, qa.evidence_ids,
                     qa.due_date, qa.last_updated
              FROM question_assignments qa
              JOIN org_entities oe ON oe.id = qa.entity_id
              WHERE qa.org_id = ${orgId}
                AND qa.status IN ('submitted','reviewed','approved')
              ORDER BY qa.last_updated DESC NULLS LAST
              LIMIT 600
            ` as Array<{
              id: string; questionnaire_item_id: string; entity_id: string; entity_name: string
              gri_code: string; line_item: string; unit: string | null; value: number | null
              response_type: string | null; narrative_body: string | null; status: string
              evidence_ids: string[] | null; due_date: string | null; last_updated: string | null
            }>

        if (assignments.length === 0) {
          // Always return the full AnomalyScanResult shape so the client
          // doesn't have to defend against missing keys.
          return res.status(200).json({
            anomalies: [],
            total: 0,
            summary: {
              total: 0, critical: 0, warn: 0, info: 0,
              suppressed_total: 0,
              by_type: {},
            },
          })
        }

        // Historical values for the relevant items (one query).
        const itemIds = Array.from(new Set((assignments as AssignmentLike[]).map(a => a.questionnaire_item_id)))
        const historyRows = itemIds.length > 0
          ? await sql`
              SELECT questionnaire_item_id, year, value::float AS value
              FROM historical_value
              WHERE questionnaire_item_id = ANY(${itemIds}::uuid[])
            ` as Array<{ questionnaire_item_id: string; year: number; value: number }>
          : []
        const historyByItem = new Map<string, HistoricalPoint[]>()
        for (const h of historyRows) {
          const arr = historyByItem.get(h.questionnaire_item_id) ?? []
          arr.push({ questionnaire_item_id: h.questionnaire_item_id, year: h.year, value: Number(h.value) })
          historyByItem.set(h.questionnaire_item_id, arr)
        }

        // Peer intensity map — per gri_code, collect all approved values across entities.
        const peerByCode = new Map<string, number[]>()
        for (const a of assignments as AssignmentLike[]) {
          if (a.value == null || a.status !== 'approved') continue
          const arr = peerByCode.get(a.gri_code) ?? []
          arr.push(Number(a.value))
          peerByCode.set(a.gri_code, arr)
        }

        // Run rules — dynamic-import the engine so the cold-start cost only
        // hits the anomaly-scan view, not every plain GET to /api/org.
        const { detectAnomaliesForAssignment } = await loadAnomalies()
        // Headlines/details in the caller's language (user.locale → Accept-Language → org market).
        const anomalyLocale = await resolveRequestLocale(sql, req, token)
        const detected: Anomaly[] = []
        for (const a of assignments as AssignmentLike[]) {
          const history = historyByItem.get(a.questionnaire_item_id) ?? []
          const peers = (peerByCode.get(a.gri_code) ?? []).filter(v => v !== Number(a.value ?? NaN))
          detected.push(...detectAnomaliesForAssignment(a, history, peers, anomalyLocale))
        }

        // Attach suppressions
        const suppressions = await sql`
          SELECT asg.assignment_id, asg.anomaly_type, asg.reason, asg.suppressed_at, u.name AS suppressed_by_name
          FROM anomaly_suppressions asg
          LEFT JOIN users u ON u.id = asg.suppressed_by
          WHERE asg.org_id = ${orgId}
        ` as Array<{ assignment_id: string; anomaly_type: string; reason: string; suppressed_at: string; suppressed_by_name: string }>
        const supMap = new Map<string, { by: string; reason: string; at: string }>()
        for (const s of suppressions) supMap.set(`${s.assignment_id}|${s.anomaly_type}`, { by: s.suppressed_by_name, reason: s.reason, at: s.suppressed_at })

        let results = detected.map(d => ({ ...d, suppressed: supMap.get(d.id) }))
        if (!includeSuppressed) results = results.filter(d => !d.suppressed)

        // Sort: critical > warn > info, newest first (coerce dates to ISO strings)
        const sev = { critical: 0, warn: 1, info: 2 } as const
        const toIso = (v: unknown): string => {
          if (!v) return ''
          if (typeof v === 'string') return v
          if (v instanceof Date) return v.toISOString()
          return String(v)
        }
        for (const r of results) {
          r.last_updated = toIso(r.last_updated)
          r.due_date = toIso(r.due_date)
        }
        results.sort((a, b) => {
          if (sev[a.severity] !== sev[b.severity]) return sev[a.severity] - sev[b.severity]
          return (b.last_updated ?? '').localeCompare(a.last_updated ?? '')
        })

        // Summary counts for the feed header
        const summary = {
          total: results.length,
          critical: results.filter(r => r.severity === 'critical').length,
          warn: results.filter(r => r.severity === 'warn').length,
          info: results.filter(r => r.severity === 'info').length,
          suppressed_total: suppressions.length,
          by_type: results.reduce<Record<string, number>>((acc, r) => { acc[r.anomaly_type] = (acc[r.anomaly_type] ?? 0) + 1; return acc }, {}),
        }

        return res.status(200).json({ anomalies: results.slice(0, limit), total: results.length, summary })
      }

      if (view === 'assurance-upload-link') {
        const id = String(req.query.id || '')
        if (!id) return res.status(400).json({ error: 'id required' })
        const rows = await sql`
          SELECT upload_token FROM assurance_requests WHERE id = ${id} AND org_id = ${orgId}
        ` as Array<{ upload_token: string | null }>
        if (rows.length === 0) return res.status(404).json({ error: 'Not found' })
        if (!rows[0].upload_token) return res.status(409).json({ error: 'Upload link is no longer active (statement already signed or request withdrawn)' })
        return res.status(200).json({ upload_token: rows[0].upload_token })
      }

      return res.status(400).json({ error: `Unknown view: ${view}` })
    }

    if (req.method === 'POST') {
      const action = String(req.body?.action || '')

      // ─── Saved views ──────────────────────────────────────
      if (action === 'save-view') {
        const page = String(req.body?.page ?? '').slice(0, 100)
        const name = String(req.body?.name ?? '').trim().slice(0, 200)
        const filters = req.body?.filters
        const isShared = Boolean(req.body?.is_shared)
        const isDefault = Boolean(req.body?.is_default)
        if (!page || !name) return res.status(400).json({ error: 'page and name required' })
        if (filters === undefined || filters === null) return res.status(400).json({ error: 'filters required' })
        // If user sets a new default, clear other defaults for (user, page).
        if (isDefault) {
          await sql`UPDATE saved_views SET is_default = false WHERE user_id = ${token.sub} AND page = ${page}`
        }
        const rows = await sql`
          INSERT INTO saved_views (org_id, user_id, page, name, filters, is_shared, is_default)
          VALUES (${orgId}, ${token.sub}, ${page}, ${name}, ${JSON.stringify(filters)}::jsonb, ${isShared}, ${isDefault})
          RETURNING id, page, name, filters, is_default, is_shared, user_id, created_at, updated_at
        ` as Array<Record<string, unknown>>
        const r = rows[0]
        return res.status(201).json({ ...r, owned_by_me: true })
      }
      if (action === 'delete-saved-view') {
        const id = String(req.body?.id ?? '')
        if (!id) return res.status(400).json({ error: 'id required' })
        // Only the owner can delete. Shared views remain visible to others.
        const del = await sql`
          DELETE FROM saved_views WHERE id = ${id} AND user_id = ${token.sub} AND org_id = ${orgId}
          RETURNING id
        ` as Array<{ id: string }>
        if (del.length === 0) return res.status(404).json({ error: 'Not found' })
        return res.status(200).json({ ok: true })
      }

      // ─── Anomaly status ───────────────────────────────────
      if (action === 'update-anomaly-status') {
        const gate = await requirePermission(req, res, 'analytics.view')
        if (!gate) return
        const key = String(req.body?.anomaly_key ?? '').slice(0, 400)
        const status = String(req.body?.status ?? '')
        const note = req.body?.note ? String(req.body.note).slice(0, 2000) : null
        const allowed = ['open', 'investigating', 'resolved', 'dismissed']
        if (!key) return res.status(400).json({ error: 'anomaly_key required' })
        if (!allowed.includes(status)) return res.status(400).json({ error: 'status must be one of ' + allowed.join(', ') })
        const rows = await sql`
          INSERT INTO anomaly_status (org_id, anomaly_key, status, note, changed_by)
          VALUES (${orgId}, ${key}, ${status}, ${note}, ${token.sub})
          ON CONFLICT (org_id, anomaly_key) DO UPDATE
            SET status = EXCLUDED.status, note = EXCLUDED.note,
                changed_by = EXCLUDED.changed_by, changed_at = now()
          RETURNING id, anomaly_key, status, note, changed_at
        ` as Array<Record<string, unknown>>
        await audit({
          orgId, userId: token.sub, action: 'anomaly.status_change',
          resourceType: 'anomaly', resourceId: key,
          details: { status, note }, ip: auditIp(req),
        })
        return res.status(200).json(rows[0])
      }

      // ─── Entities ─────────────────────────────────────────
      if (action === 'add-entity') {
        // Org-tree mutation → admin.org.
        const gate = await requirePermission(req, res, 'admin.org')
        if (!gate) return
        try { entityActionSchema.parse(req.body) } catch (e) {
          if (e instanceof z.ZodError) return res.status(400).json({ error: 'Invalid input', issues: e.issues })
          throw e
        }
        const { parent_id, type, name, code, country, equity, industry, included_from } = req.body
        if (!type || !name) return res.status(400).json({ error: 'type and name required' })
        if (!(await ensureOwned(sql, res, orgId, [['org_entities', [parent_id]]]))) return
        // Tree shape (集团 → 二级单位 → 基地): a child type sits under an allowed parent type.
        const allowedParents = ENTITY_PARENT_TYPES[type]
        if (!allowedParents) return res.status(400).json({ error: `Unknown entity type '${type}'`, code: 'invalid_type' })
        if (parent_id) {
          const parent = (await sql`SELECT type FROM org_entities WHERE id = ${parent_id} AND org_id = ${orgId}` as Array<{ type: string }>)[0]
          if (!parent || !allowedParents.includes(parent.type)) {
            return res.status(422).json({ error: `A ${type} cannot sit under a ${parent?.type ?? 'missing parent'}`, code: 'invalid_parent' })
          }
        } else if (type !== 'group') {
          return res.status(422).json({ error: 'Only the group can be the top of the tree', code: 'invalid_parent' })
        }
        const newId = crypto.randomUUID()
        const [created] = await sql.transaction([
          sql`
            INSERT INTO org_entities (id, org_id, parent_id, type, name, code, country, equity, industry, included_from)
            VALUES (${newId}, ${orgId}, ${parent_id || null}, ${type}, ${name}, ${code || null}, ${country || null}, ${equity ?? null}, ${industry || null}, ${included_from || null})
            RETURNING id, parent_id, type, name, code, country, equity, industry, included_from::text AS included_from, created_at
          `,
          sql`INSERT INTO audit_log (org_id, user_id, action, resource_type, resource_id, details, ip_address)
              VALUES (${orgId}, ${token.sub}, 'entity.create', 'org_entity', ${newId}, ${JSON.stringify({ name, type, parent_id: parent_id || null })}::jsonb, ${auditIp(req)})`,
        ]) as unknown as Array<Array<Record<string, unknown>>>
        return res.status(201).json(created[0])
      }
      if (action === 'update-entity') {
        // Org-tree mutation → admin.org.
        const gate = await requirePermission(req, res, 'admin.org')
        if (!gate) return
        try { entityActionSchema.parse(req.body) } catch (e) {
          if (e instanceof z.ZodError) return res.status(400).json({ error: 'Invalid input', issues: e.issues })
          throw e
        }
        const { id, name, code, country, equity, industry, parent_id, included_from } = req.body
        if (!id) return res.status(400).json({ error: 'id required' })
        if (!(await ensureOwned(sql, res, orgId, [['org_entities', [id, parent_id]]]))) return
        if (parent_id && await wouldCreateCycle(sql, orgId, id, parent_id)) {
          return res.status(409).json({ error: 'An entity cannot be moved under itself or its descendants', code: 'cycle' })
        }
        await sql`
          UPDATE org_entities SET
            name     = COALESCE(${name}, name),
            code     = COALESCE(${code}, code),
            country  = COALESCE(${country}, country),
            equity   = COALESCE(${equity}, equity),
            industry = COALESCE(${industry}, industry),
            included_from = COALESCE(${included_from ?? null}::date, included_from),
            parent_id = COALESCE(${parent_id}, parent_id)
          WHERE id = ${id} AND org_id = ${orgId}
        `
        await audit({ orgId, userId: token.sub, action: 'entity.update', resourceType: 'org_entity', resourceId: id, details: { name, parent_id: parent_id ?? null }, ip: auditIp(req) })
        return res.status(200).json({ ok: true })
      }
      if (action === 'remove-entity') {
        // Org-tree mutation → admin.org.
        const gate = await requirePermission(req, res, 'admin.org')
        if (!gate) return
        const { id } = req.body
        if (!id || !uuid.safeParse(id).success) return res.status(400).json({ error: 'valid id required' })
        // An entity that already carries assignments is not deleted (the cascade would drop their data).
        const used = await sql`
          WITH RECURSIVE sub AS (
            SELECT id FROM org_entities WHERE id = ${id} AND org_id = ${orgId}
            UNION SELECT e.id FROM org_entities e JOIN sub ON e.parent_id = sub.id
          ) SELECT count(*)::int AS n FROM question_assignments WHERE entity_id IN (SELECT id FROM sub)
        ` as Array<{ n: number }>
        if ((used[0]?.n ?? 0) > 0) return res.status(409).json({ error: 'This unit has assignments; reassign them first', code: 'entity_in_use', assignments: used[0].n })
        // Cascade via FK ON DELETE CASCADE
        await sql`DELETE FROM org_entities WHERE id = ${id} AND org_id = ${orgId}`
        await audit({ orgId, userId: token.sub, action: 'entity.delete', resourceType: 'org_entity', resourceId: id, details: {}, ip: auditIp(req) })
        return res.status(200).json({ ok: true })
      }

      // ─── Members ──────────────────────────────────────────
      if (action === 'add-member') {
        // Membership mutation → admin.users.
        const gate = await requirePermission(req, res, 'admin.users')
        if (!gate) return
        try { memberActionSchema.parse(req.body) } catch (e) {
          if (e instanceof z.ZodError) return res.status(400).json({ error: 'Invalid input', issues: e.issues })
          throw e
        }
        const { entity_id, email, name, role, user_id } = req.body
        if (!entity_id || !email || !name || !role) return res.status(400).json({ error: 'entity_id, email, name, role required' })
        if (!(await ensureOwned(sql, res, orgId, [['org_entities', [entity_id]], ['users', [user_id]]]))) return
        // One role model: the membership role is a role of this org, granted
        // under the same rules as /api/users (tenant-owned, ≤ caller's rank and
        // permissions, never self). For a linked user it becomes their role.
        const roleRows = await sql`SELECT id FROM roles WHERE org_id = ${orgId} AND slug = ${role}` as Array<{ id: string }>
        if (roleRows.length === 0) return res.status(404).json({ error: `Unknown role '${role}'`, code: 'role_not_found' })
        const grant = await checkRoleGrant(sql, gate, [roleRows[0].id], user_id || null)
        if (!grant.ok) return res.status(grant.status).json({ error: grant.error, code: grant.code })
        if (user_id) await setUserRole(sql, user_id, orgId, role, token.sub)
        const created = await sql`
          INSERT INTO org_members (org_id, user_id, entity_id, email, name, role)
          VALUES (${orgId}, ${user_id || null}, ${entity_id}, ${email.toLowerCase().trim()}, ${name}, ${role})
          ON CONFLICT (org_id, email, entity_id) DO UPDATE SET name = EXCLUDED.name, role = EXCLUDED.role
          RETURNING id, user_id, entity_id, email, name, role, created_at
        `
        return res.status(201).json(created[0])
      }
      if (action === 'remove-member') {
        // Membership mutation → admin.users.
        const gate = await requirePermission(req, res, 'admin.users')
        if (!gate) return
        const { id } = req.body
        if (!id || !uuid.safeParse(id).success) return res.status(400).json({ error: 'valid id required' })
        await sql`DELETE FROM org_members WHERE id = ${id} AND org_id = ${orgId}`
        return res.status(200).json({ ok: true })
      }

      // ─── Assignments ──────────────────────────────────────
      // ─── Collection workflow (api/_collection.ts) ─────────────
      if (action === 'add-assignment') {
        const gate = await requirePermission(req, res, 'admin.assignments')
        if (!gate) return
        return collection.addAssignment({ req, res, sql, token }, gate)
      }
      if (action === 'bulk-add-assignments') {
        // Caps at 500 items/call so a typo doesn't fan out the whole questionnaire.
        const gate = await requirePermission(req, res, 'admin.assignments')
        if (!gate) return
        return collection.bulkAddAssignments({ req, res, sql, token }, gate)
      }
      if (action === 'update-assignment') {
        // Data entry, workflow transitions (state machine + four-eyes + routing
        // + entity scope), deadlines/RACI, with an optimistic version check.
        return collection.updateAssignment({ req, res, sql, token })
      }
      if (action === 'remove-assignment') {
        const gate = await requirePermission(req, res, 'admin.assignments')
        if (!gate) return
        return collection.removeAssignment({ req, res, sql, token }, gate)
      }
      if (action === 'chase-assignment') {
        // 催办: at most one manual reminder per item per 24 h.
        return collection.chaseAssignment({ req, res, sql, token })
      }

      // ─── Framework enablement (per-tenant) ───────────
      if (action === 'enable-framework') {
        // Per-tenant framework toggle → admin.org.
        const gate = await requirePermission(req, res, 'admin.org')
        if (!gate) return
        const { framework_id } = req.body
        if (!framework_id) return res.status(400).json({ error: 'framework_id required' })
        // Frameworks are licensed per tenant at provisioning (NULL = every catalogue framework).
        const lic = await sql`SELECT licensed_frameworks FROM organisations WHERE id = ${orgId}` as Array<{ licensed_frameworks: string[] | null }>
        if (lic[0]?.licensed_frameworks && !lic[0].licensed_frameworks.includes(String(framework_id))) {
          return res.status(403).json({ error: 'Framework not licensed for this organisation', code: 'framework_not_licensed' })
        }
        await sql`
          INSERT INTO org_framework_enablement (org_id, framework_id, enabled, enabled_by)
          VALUES (${orgId}, ${framework_id}, true, ${token.sub})
          ON CONFLICT (org_id, framework_id) DO UPDATE SET enabled = true, enabled_at = now(), enabled_by = EXCLUDED.enabled_by
        `
        return res.status(200).json({ ok: true })
      }
      if (action === 'disable-framework') {
        // Per-tenant framework toggle → admin.org.
        const gate = await requirePermission(req, res, 'admin.org')
        if (!gate) return
        const { framework_id } = req.body
        if (!framework_id) return res.status(400).json({ error: 'framework_id required' })
        await sql`
          UPDATE org_framework_enablement SET enabled = false
          WHERE org_id = ${orgId} AND framework_id = ${framework_id}
        `
        return res.status(200).json({ ok: true })
      }
      // ─── Targets (SBTi etc.) ─────────────────────────
      if (action === 'upsert-target') {
        // Target mgmt → admin.org.
        const gate = await requirePermission(req, res, 'admin.org')
        if (!gate) return
        const { id, framework_id, kind, label, scope_coverage, baseline_year, baseline_value, baseline_unit, target_year, target_reduction_pct, status, validated_by, notes } = req.body
        if (!kind || !label || baseline_year == null || baseline_value == null || target_year == null || target_reduction_pct == null) {
          return res.status(400).json({ error: 'kind, label, baseline_year, baseline_value, target_year, target_reduction_pct required' })
        }
        if (id) {
          await sql`
            UPDATE org_targets SET
              label = ${label}, scope_coverage = ${scope_coverage || ''},
              baseline_year = ${baseline_year}, baseline_value = ${baseline_value}, baseline_unit = ${baseline_unit || 'tCO2e'},
              target_year = ${target_year}, target_reduction_pct = ${target_reduction_pct},
              status = ${status || 'committed'}, validated_by = ${validated_by || null}, notes = ${notes || null},
              updated_at = now()
            WHERE id = ${id} AND org_id = ${orgId}
          `
          return res.status(200).json({ ok: true, id })
        }
        const rows = await sql`
          INSERT INTO org_targets (org_id, framework_id, kind, label, scope_coverage, baseline_year, baseline_value, baseline_unit, target_year, target_reduction_pct, status, validated_by, notes)
          VALUES (${orgId}, ${framework_id || 'gri'}, ${kind}, ${label}, ${scope_coverage || ''}, ${baseline_year}, ${baseline_value}, ${baseline_unit || 'tCO2e'}, ${target_year}, ${target_reduction_pct}, ${status || 'committed'}, ${validated_by || null}, ${notes || null})
          RETURNING id
        ` as Array<{ id: string }>
        return res.status(201).json({ ok: true, id: rows[0].id })
      }
      if (action === 'remove-target') {
        // Target mgmt → admin.org.
        const gate = await requirePermission(req, res, 'admin.org')
        if (!gate) return
        const { id } = req.body
        if (!id || !uuid.safeParse(id).success) return res.status(400).json({ error: 'valid id required' })
        await sql`DELETE FROM org_targets WHERE id = ${id} AND org_id = ${orgId}`
        return res.status(200).json({ ok: true })
      }

      // ─── Material topics / DMA ───────────────────────
      if (action === 'upsert-material-topic') {
        // Material-topic mgmt → admin.org.
        const gate = await requirePermission(req, res, 'admin.org')
        if (!gate) return
        const { id, framework_id, topic_name, topic_category, linked_gri_codes, impact_score, financial_score, dma_status, rationale, owner_email } = req.body
        if (!topic_name) return res.status(400).json({ error: 'topic_name required' })
        // impact_score / financial_score are INTEGER columns. Coerce floats
        // (e.g. 4.7) to int so callers can pass the natural materiality
        // matrix scale without tripping `invalid input syntax for type integer`.
        const impactInt   = impact_score   == null ? null : Math.round(Number(impact_score))
        const financialInt = financial_score == null ? null : Math.round(Number(financial_score))
        if (id) {
          await sql`
            UPDATE material_topics SET
              topic_name = ${topic_name}, topic_category = ${topic_category || null},
              linked_gri_codes = ${JSON.stringify(linked_gri_codes || [])}::jsonb,
              impact_score = ${impactInt}, financial_score = ${financialInt},
              dma_status = ${dma_status || 'identified'},
              rationale = ${rationale || null}, owner_email = ${owner_email || null},
              assessed_at = ${dma_status && dma_status !== 'identified' ? new Date().toISOString() : null}
            WHERE id = ${id} AND org_id = ${orgId}
          `
          return res.status(200).json({ ok: true, id })
        }
        const rows = await sql`
          INSERT INTO material_topics (org_id, framework_id, topic_name, topic_category, linked_gri_codes, impact_score, financial_score, dma_status, rationale, owner_email, assessed_at)
          VALUES (${orgId}, ${framework_id || 'gri'}, ${topic_name}, ${topic_category || null},
                  ${JSON.stringify(linked_gri_codes || [])}::jsonb,
                  ${impactInt}, ${financialInt}, ${dma_status || 'identified'},
                  ${rationale || null}, ${owner_email || null},
                  ${dma_status && dma_status !== 'identified' ? new Date().toISOString() : null})
          ON CONFLICT (org_id, framework_id, topic_name) DO UPDATE SET
            impact_score = EXCLUDED.impact_score, financial_score = EXCLUDED.financial_score,
            dma_status = EXCLUDED.dma_status, rationale = EXCLUDED.rationale
          RETURNING id
        ` as Array<{ id: string }>
        return res.status(201).json({ ok: true, id: rows[0]?.id })
      }
      if (action === 'remove-material-topic') {
        // Material-topic mgmt → admin.org.
        const gate = await requirePermission(req, res, 'admin.org')
        if (!gate) return
        const { id } = req.body
        if (!id || !uuid.safeParse(id).success) return res.status(400).json({ error: 'valid id required' })
        await sql`DELETE FROM material_topics WHERE id = ${id} AND org_id = ${orgId}`
        return res.status(200).json({ ok: true })
      }

      // ─── Reporting periods ──────────────────────────
      if (action === 'create-period') {
        // Period mgmt → admin.org.
        const gate = await requirePermission(req, res, 'admin.org')
        if (!gate) return
        const { framework_id, year, label, start_date, end_date, submission_deadline, notes } = req.body
        if (!year || !label) return res.status(400).json({ error: 'year and label required' })
        // 数据截止日 — the internal data cut-off; new assignments default their due date to it.
        const cutoff = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional().safeParse(req.body.data_cutoff)
        if (!cutoff.success) return res.status(400).json({ error: 'data_cutoff must be YYYY-MM-DD', code: 'invalid_input' })
        if (cutoff.data && submission_deadline && cutoff.data > String(submission_deadline)) {
          return res.status(422).json({ error: 'The data cut-off must be on or before the submission deadline', code: 'cutoff_after_deadline' })
        }
        const rows = await sql`
          INSERT INTO reporting_periods (org_id, framework_id, year, label, status, start_date, end_date, submission_deadline, data_cutoff, notes)
          VALUES (${orgId}, ${framework_id || 'gri'}, ${year}, ${label}, 'setup', ${start_date || null}, ${end_date || null}, ${submission_deadline || null}, ${cutoff.data ?? null}, ${notes || null})
          ON CONFLICT (org_id, framework_id, year) DO UPDATE SET
            label = EXCLUDED.label, start_date = EXCLUDED.start_date, end_date = EXCLUDED.end_date,
            submission_deadline = EXCLUDED.submission_deadline, data_cutoff = EXCLUDED.data_cutoff, notes = EXCLUDED.notes
          RETURNING id
        ` as Array<{ id: string }>
        // Create-or-link this org's reporting_year for the period's year, so
        // data entry has a year to write into (api/_periodYear.ts).
        const yearSync = await syncPeriodReportingYearSafe(sql, orgId, rows[0].id, { create: true })
        return res.status(201).json({ ok: true, id: rows[0].id, ...yearSync })
      }
      if (action === 'transition-period') {
        // Period lifecycle → admin.org.
        const gate = await requirePermission(req, res, 'admin.org')
        if (!gate) return
        const { id, status } = req.body
        if (!id || !status) return res.status(400).json({ error: 'id and status required' })
        if (!uuid.safeParse(id).success) return res.status(400).json({ error: 'id must be a UUID' })
        const valid = ['setup', 'active', 'locked', 'published', 'archived']
        if (!valid.includes(status)) return res.status(400).json({ error: `status must be one of ${valid.join(', ')}` })

        // Look up period metadata for the chain record
        const periodRows = await sql`SELECT label, year FROM reporting_periods WHERE id = ${id} AND org_id = ${orgId}` as Array<{ label: string; year: number }>
        const periodMeta = periodRows[0] ?? { label: 'unknown', year: 0 }

        if (status === 'locked') {
          await sql`UPDATE reporting_periods SET status = 'locked', locked_at = now(), locked_by = ${token.sub} WHERE id = ${id} AND org_id = ${orgId}`
          await appendChainRecord(sql, orgId, {
            record_type: 'period_locked',
            reference_id: id,
            event_type: 'Anchored',
            facility_name: periodMeta.label,
            metadata: { label: periodMeta.label, year: periodMeta.year, actor: token.email },
          })
        } else if (status === 'published') {
          // Use the current chain tip hash as the publish_hash — this cryptographically
          // binds the published report to the full history of every assignment/status change.
          const { data_hash } = await appendChainRecord(sql, orgId, {
            record_type: 'period_published',
            reference_id: id,
            event_type: 'Report Generated',
            facility_name: periodMeta.label,
            metadata: { label: periodMeta.label, year: periodMeta.year, actor: token.email },
          })
          await sql`UPDATE reporting_periods SET status = 'published', published_at = now(), published_by = ${token.sub}, publish_hash = ${data_hash} WHERE id = ${id} AND org_id = ${orgId}`
        } else {
          await sql`UPDATE reporting_periods SET status = ${status} WHERE id = ${id} AND org_id = ${orgId}`
        }
        // Keep the org's reporting_year in step with the period lifecycle.
        // Open states create-or-link the year; closing states only update an
        // existing one (api/_periodYear.ts).
        const yearSync = await syncPeriodReportingYearSafe(sql, orgId, id, {
          create: status === 'setup' || status === 'active' || status === 'locked',
        })
        return res.status(200).json({ ok: true, ...yearSync })
      }

      // ─── Comments ───────────────────────────────────
      if (action === 'add-comment') {
        const {
          assignment_id, body, kind,
          parent_comment_id,
          mentioned_user_emails,
          is_request_for_review,
        } = req.body as {
          assignment_id?: string
          body?: string
          kind?: string
          parent_comment_id?: string
          mentioned_user_emails?: string[]
          is_request_for_review?: boolean
        }
        if (!assignment_id || !body) return res.status(400).json({ error: 'assignment_id and body required' })
        if (!(await ensureOwned(sql, res, orgId, [['question_assignments', [assignment_id]]]))) return
        // Resolve author identity
        const userRows = await sql`SELECT name, email FROM users WHERE id = ${token.sub}` as Array<{ name: string; email: string }>
        const u = userRows[0] ?? { name: token.email, email: token.email }

        // Flatten replies-to-replies: if the parent itself has a parent, treat
        // this as a sibling reply (one level deep maximum).
        let resolvedParent: string | null = null
        if (parent_comment_id) {
          const parentRows = await sql`SELECT id, parent_comment_id FROM assignment_comments WHERE id = ${parent_comment_id} AND assignment_id = ${assignment_id}` as Array<{ id: string; parent_comment_id: string | null }>
          if (parentRows[0]) {
            resolvedParent = parentRows[0].parent_comment_id ?? parentRows[0].id
          }
        }

        // Resolve @mentions: look up users by email within the same org. Only
        // mentions that match a real org member are persisted.
        const cleanEmails = Array.isArray(mentioned_user_emails)
          ? mentioned_user_emails.map(e => String(e).trim().toLowerCase()).filter(Boolean)
          : []
        let mentionedIds: string[] = []
        let mentionedRows: Array<{ id: string; email: string; name: string }> = []
        if (cleanEmails.length > 0) {
          mentionedRows = await sql`
            SELECT DISTINCT u.id, u.email, u.name
            FROM users u
            JOIN org_members m ON m.user_id = u.id
            WHERE m.org_id = ${orgId} AND lower(u.email) = ANY(${cleanEmails})
          ` as Array<{ id: string; email: string; name: string }>
          mentionedIds = mentionedRows.map(r => r.id)
        }

        const requestReview = !!is_request_for_review
        const safeKind = kind || (requestReview ? 'review_decision' : 'comment')

        const rows = await sql`
          INSERT INTO assignment_comments (
            assignment_id, author_user_id, author_name, author_email, body, kind,
            parent_comment_id, mentioned_user_ids, is_request_for_review
          )
          VALUES (
            ${assignment_id}, ${token.sub}, ${u.name}, ${u.email}, ${body}, ${safeKind},
            ${resolvedParent}, ${mentionedIds}, ${requestReview}
          )
          RETURNING id, assignment_id, author_user_id, author_name, author_email, body, kind,
                    parent_comment_id, mentioned_user_ids, is_request_for_review,
                    resolved_at, resolved_by, created_at
        ` as Array<{
          id: string; assignment_id: string; author_user_id: string | null;
          author_name: string; author_email: string; body: string; kind: string;
          parent_comment_id: string | null; mentioned_user_ids: string[] | null;
          is_request_for_review: boolean | null; resolved_at: string | null;
          resolved_by: string | null; created_at: string;
        }>

        const asg = await sql`SELECT assignee_email, assignee_user_id, gri_code FROM question_assignments WHERE id = ${assignment_id} AND org_id = ${orgId}` as Array<{ assignee_email: string; assignee_user_id: string | null; gri_code: string }>
        const disclosure = asg[0]?.gri_code ?? 'a disclosure'

        // Notify the assignee (if they're not the author)
        if (asg[0] && asg[0].assignee_email.toLowerCase() !== u.email.toLowerCase()) {
          await notify({
            orgId,
            userId: asg[0].assignee_user_id,
            toEmail: asg[0].assignee_email,
            kind: 'comment',
            subject: `${u.name} commented on ${disclosure}`,
            body: body.slice(0, 140),
            message: { key: 'notify.comment', params: { actor: u.name, code: disclosure, text: body.slice(0, 140) } },
            route: '/my-tasks',
            relatedAssignmentId: assignment_id,
          })
        }

        // Notify each @mentioned user (skip the author, skip the assignee
        // who's already been notified).
        const alreadyNotified = new Set<string>([
          u.email.toLowerCase(),
          asg[0]?.assignee_email.toLowerCase() ?? '',
        ])
        for (const m of mentionedRows) {
          if (alreadyNotified.has(m.email.toLowerCase())) continue
          alreadyNotified.add(m.email.toLowerCase())
          await notify({
            orgId,
            userId: m.id,
            toEmail: m.email,
            kind: 'mention',
            subject: `${u.name} mentioned you on ${disclosure}`,
            body: body.slice(0, 140),
            message: { key: 'notify.mention', params: { actor: u.name, code: disclosure, text: body.slice(0, 140) } },
            route: '/my-tasks',
            relatedAssignmentId: assignment_id,
          })
        }

        // "Request for review" → notify everyone with reviewer/approver roles
        // on this org (group_sustainability_officer + auditor). They become
        // the candidate reviewers for the work queue.
        if (requestReview) {
          const reviewers = await sql`
            SELECT DISTINCT u.id AS user_id, u.email, u.name
            FROM users u
            JOIN user_roles ur ON ur.user_id = u.id
            JOIN role_permissions rp ON rp.role_id = ur.role_id
            JOIN permissions p ON p.id = rp.permission_id
            WHERE u.org_id = ${orgId} AND u.is_active = true
              AND p.resource = 'workflow' AND p.action IN ('review', 'approve')
          ` as Array<{ user_id: string | null; email: string; name: string }>
          for (const r of reviewers) {
            if (alreadyNotified.has(r.email.toLowerCase())) continue
            alreadyNotified.add(r.email.toLowerCase())
            await notify({
              orgId,
              userId: r.user_id,
              toEmail: r.email,
              kind: 'review_request',
              subject: `${u.name} requested a review on ${disclosure}`,
              body: body.slice(0, 140),
              message: { key: 'notify.review_request', params: { actor: u.name, code: disclosure, text: body.slice(0, 140) } },
              route: '/work/review',
              relatedAssignmentId: assignment_id,
            })
          }
        }

        await appendChainRecord(sql, orgId, {
          record_type: 'comment_posted',
          reference_id: assignment_id,
          event_type: 'Submitted',
          facility_name: asg[0]?.gri_code ?? null,
          metadata: { author: u.email, body_hash: body.slice(0, 120), mentions: mentionedIds.length, review_requested: requestReview },
        })
        return res.status(201).json(rows[0])
      }

      // Resolve / reopen a comment thread.
      if (action === 'resolve-comment' || action === 'reopen-comment') {
        const { id } = req.body as { id?: string }
        if (!id) return res.status(400).json({ error: 'id required' })
        // Gate: original author OR anyone with workflow.approve.
        const rows = await sql`
          SELECT c.author_user_id, c.author_email
          FROM assignment_comments c
          JOIN question_assignments qa ON qa.id = c.assignment_id
          WHERE c.id = ${id} AND qa.org_id = ${orgId}
        ` as Array<{ author_user_id: string | null; author_email: string }>
        if (rows.length === 0) return res.status(404).json({ error: 'comment not found' })
        const isAuthor = rows[0].author_email.toLowerCase() === token.email.toLowerCase()
        if (!isAuthor) {
          const gate = await requirePermission(req, res, 'workflow.approve')
          if (!gate) return
        }
        if (action === 'resolve-comment') {
          await sql`UPDATE assignment_comments SET resolved_at = now(), resolved_by = ${token.sub} WHERE id = ${id}`
        } else {
          await sql`UPDATE assignment_comments SET resolved_at = NULL, resolved_by = NULL WHERE id = ${id}`
        }
        return res.status(200).json({ ok: true })
      }

      // ─── Notifications ──────────────────────────────
      if (action === 'mark-notification-read') {
        const { id } = req.body
        if (id === 'all') {
          await sql`UPDATE notifications SET read_at = now() WHERE org_id = ${orgId} AND lower(recipient_email) = ${token.email.toLowerCase()} AND read_at IS NULL`
        } else if (id) {
          await sql`UPDATE notifications SET read_at = now() WHERE id = ${id} AND lower(recipient_email) = ${token.email.toLowerCase()}`
        } else {
          return res.status(400).json({ error: 'id or "all" required' })
        }
        return res.status(200).json({ ok: true })
      }

      // ─── Materiality assessments ────────────────────
      if (action === 'upsert-materiality-assessment') {
        // Materiality assessment mgmt → admin.org.
        const gate = await requirePermission(req, res, 'admin.org')
        if (!gate) return
        const { id, framework_id, label, kind, status, methodology, conducted_by, conducted_on, stakeholders_engaged } = req.body
        if (!label) return res.status(400).json({ error: 'label required' })
        if (id) {
          await sql`
            UPDATE materiality_assessments SET
              label = ${label}, kind = ${kind || 'gri3'}, status = ${status || 'draft'},
              methodology = ${methodology || null}, conducted_by = ${conducted_by || null},
              conducted_on = ${conducted_on || null},
              stakeholders_engaged = ${JSON.stringify(stakeholders_engaged || [])}::jsonb,
              updated_at = now()
            WHERE id = ${id} AND org_id = ${orgId}
          `
          return res.status(200).json({ ok: true, id })
        }
        const rows = await sql`
          INSERT INTO materiality_assessments (org_id, framework_id, label, kind, status, methodology, conducted_by, conducted_on, stakeholders_engaged)
          VALUES (${orgId}, ${framework_id || 'gri'}, ${label}, ${kind || 'gri3'}, ${status || 'draft'},
                  ${methodology || null}, ${conducted_by || null}, ${conducted_on || null},
                  ${JSON.stringify(stakeholders_engaged || [])}::jsonb)
          RETURNING id
        ` as Array<{ id: string }>
        return res.status(201).json({ ok: true, id: rows[0].id })
      }

      if (action === 'set-preferred-framework') {
        // User-level preference — persists the framework selector choice across sessions + devices.
        const { framework_id } = req.body
        if (!framework_id) return res.status(400).json({ error: 'framework_id required' })
        await sql`UPDATE users SET preferred_framework_id = ${framework_id} WHERE id = ${token.sub}`
        return res.status(200).json({ ok: true })
      }

      // Publishing is the report lifecycle's (api/reports/index.ts): only a
      // locked, signed version can be published.
      if (action === 'request-assurance') {
        // Assurance request → reports.publish (same audience that publishes).
        const gate = await requirePermission(req, res, 'reports.publish')
        if (!gate) return
        const { period_id, auditor_name, auditor_email, auditor_firm, opinion_type, isae_reference, notes } = req.body ?? {}
        if (!period_id || !auditor_email) return res.status(400).json({ error: 'period_id and auditor_email required' })
        if (!(await ensureOwned(sql, res, orgId, [['reporting_periods', [period_id]]]))) return
        const uploadToken = generateVerificationToken()
        const rows = await sql`
          INSERT INTO assurance_requests (
            org_id, period_id, requested_by,
            auditor_name, auditor_email, auditor_firm,
            opinion_type, isae_reference, notes, upload_token
          ) VALUES (
            ${orgId}, ${period_id}, ${token.sub},
            ${auditor_name || null}, ${auditor_email}, ${auditor_firm || null},
            ${opinion_type || null}, ${isae_reference || 'ISAE 3000 (Revised)'}, ${notes || null}, ${uploadToken}
          ) RETURNING id
        ` as Array<{ id: string }>
        await appendChainRecord(sql, orgId, {
          record_type: 'assurance_requested',
          reference_id: rows[0].id,
          event_type: 'Submitted',
          facility_name: auditor_firm ?? auditor_email,
          metadata: { auditor_email, auditor_firm, opinion_type, requester: token.email },
        })
        return res.status(201).json({ ok: true, id: rows[0].id, upload_token: uploadToken })
      }

      if (action === 'withdraw-assurance') {
        // Assurance withdrawal → reports.publish.
        const gate = await requirePermission(req, res, 'reports.publish')
        if (!gate) return
        const { id } = req.body ?? {}
        if (!id || !uuid.safeParse(id).success) return res.status(400).json({ error: 'valid id required' })
        const rows = await sql`
          UPDATE assurance_requests SET status = 'withdrawn', upload_token = NULL
          WHERE id = ${id} AND org_id = ${orgId} AND status = 'pending'
          RETURNING id
        ` as Array<{ id: string }>
        if (rows.length === 0) return res.status(409).json({ error: 'Only pending requests can be withdrawn' })
        return res.status(200).json({ ok: true })
      }

      // ─── Materiality — finalize verdict ───────────────────
      // Applies the threshold to every assessed topic and writes is_material +
      // dma_status. Audit-logged. Returns counts so the UI can confirm.
      if (action === 'finalize-materiality') {
        const gate = await requirePermission(req, res, 'admin.org')
        if (!gate) return
        // Re-use the same logic as POST /api/materiality?action=finalize so the
        // two endpoints stay consistent. Threshold defaults to 3.0.
        await sql`
          UPDATE material_topics SET
            is_material = (COALESCE(impact_score,0) >= COALESCE(threshold, 3.0))
                          OR (COALESCE(financial_score,0) >= COALESCE(threshold, 3.0)),
            dma_status = CASE
              WHEN (COALESCE(impact_score,0) >= COALESCE(threshold, 3.0))
                OR (COALESCE(financial_score,0) >= COALESCE(threshold, 3.0))
              THEN 'material'
              ELSE 'not_material'
            END,
            assessed_at = now()
          WHERE org_id = ${orgId}
            AND (impact_score IS NOT NULL OR financial_score IS NOT NULL)
        `
        const counts = await sql`
          SELECT
            COUNT(*) FILTER (WHERE dma_status = 'material')::int AS material_count,
            COUNT(*) FILTER (WHERE dma_status = 'not_material')::int AS not_material_count
          FROM material_topics WHERE org_id = ${orgId}
        ` as Array<{ material_count: number; not_material_count: number }>
        await audit({
          orgId, userId: token.sub, action: 'materiality.finalized',
          resourceType: 'materiality', resourceId: orgId,
          details: counts[0], ip: auditIp(req),
        })
        return res.status(200).json({ ok: true, ...counts[0] })
      }

      // ─── Anomaly suppression ──────────────────────────────
      if (action === 'suppress-anomaly') {
        // Suppressing flagged anomalies → reviewer/approver authority.
        const gate = await requirePermission(req, res, 'workflow.approve')
        if (!gate) return
        const { assignment_id, anomaly_type, reason } = req.body ?? {}
        if (!assignment_id || !anomaly_type || !reason) return res.status(400).json({ error: 'assignment_id, anomaly_type and reason required' })
        if (String(reason).trim().length < 10) return res.status(400).json({ error: 'Reason must be at least 10 characters — explain why' })
        // Confirm ownership
        const ar = await sql`SELECT id FROM question_assignments WHERE id = ${assignment_id} AND org_id = ${orgId}` as Array<{ id: string }>
        if (ar.length === 0) return res.status(404).json({ error: 'Assignment not found' })
        await sql`
          INSERT INTO anomaly_suppressions (org_id, assignment_id, anomaly_type, reason, suppressed_by)
          VALUES (${orgId}, ${assignment_id}, ${anomaly_type}, ${reason}, ${token.sub})
          ON CONFLICT (assignment_id, anomaly_type) DO UPDATE
          SET reason = EXCLUDED.reason, suppressed_by = EXCLUDED.suppressed_by, suppressed_at = now()
        `
        await appendChainRecord(sql, orgId, {
          record_type: 'anomaly_suppressed',
          reference_id: assignment_id,
          event_type: 'Submitted',
          facility_name: 'anomaly feed',
          metadata: { anomaly_type, reason, actor: token.email },
        })
        return res.status(200).json({ ok: true })
      }
      if (action === 'restore-anomaly') {
        // Restoring suppressed anomalies → reviewer/approver authority.
        const gate = await requirePermission(req, res, 'workflow.approve')
        if (!gate) return
        const { assignment_id, anomaly_type } = req.body ?? {}
        if (!assignment_id || !anomaly_type) return res.status(400).json({ error: 'assignment_id and anomaly_type required' })
        await sql`DELETE FROM anomaly_suppressions WHERE org_id = ${orgId} AND assignment_id = ${assignment_id} AND anomaly_type = ${anomaly_type}`
        return res.status(200).json({ ok: true })
      }

      if (action === 'rotate-upload-token') {
        // Rotating an assurance upload link → reports.publish.
        const gate = await requirePermission(req, res, 'reports.publish')
        if (!gate) return
        // Generate a fresh link if the previous one was lost/leaked.
        const { id } = req.body ?? {}
        if (!id || !uuid.safeParse(id).success) return res.status(400).json({ error: 'valid id required' })
        const newToken = generateVerificationToken()
        const rows = await sql`
          UPDATE assurance_requests SET upload_token = ${newToken}
          WHERE id = ${id} AND org_id = ${orgId} AND status = 'pending'
          RETURNING id
        ` as Array<{ id: string }>
        if (rows.length === 0) return res.status(409).json({ error: 'Can only rotate token on pending requests' })
        return res.status(200).json({ ok: true, upload_token: newToken })
      }

      return res.status(400).json({ error: `Unknown action: ${action}` })
    }

    return res.status(405).json({ error: 'Method not allowed' })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error'
    return res.status(500).json({ error: message })
  }
}
