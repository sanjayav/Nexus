/** Per-organisation framework enablement, preference and coverage. */
import { AppError } from '../../http/errors.js'
import { q } from '../../http/validate.js'
import { disableFrameworkBody, enableFrameworkBody, setPreferredFrameworkBody } from '../../../shared/contracts/org.js'
import { orgAction, viewQuery, VIEW } from '../kit.js'

export const views = {
  /** The frameworks this organisation has turned on (source of the framework selector). */
  'enabled-frameworks': orgAction({
    permission: VIEW,
    schema: viewQuery('enabled-frameworks', {}),
    run: async (ctx) => ctx.sql`
      SELECT framework_id, enabled, enabled_at
      FROM org_framework_enablement
      WHERE org_id = ${ctx.orgId} AND enabled = true
      ORDER BY enabled_at ASC
    `,
  }),

  /** Per-framework assignment coverage for dashboards. */
  'framework-progress': orgAction({
    permission: 'reports.view',
    schema: viewQuery('framework-progress', {}),
    run: async (ctx) => ctx.sql`
      SELECT
        framework_id,
        COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE status = 'approved')::int AS approved,
        COUNT(*) FILTER (WHERE status IN ('submitted','reviewed'))::int AS in_review,
        COUNT(*) FILTER (WHERE status IN ('not_started','in_progress','rejected'))::int AS open
      FROM question_assignments
      WHERE org_id = ${ctx.orgId}
      GROUP BY framework_id
    `,
  }),

  /**
   * Content index (对标索引表): one row per disclosure (gri_code, line_item).
   * questionnaire_item holds one row per cell (entity × year × breakdown), so
   * it is aggregated per disclosure before joining the assignments. *_zh
   * columns are read via to_jsonb(row): NULL where a column does not exist.
   */
  'content-index': orgAction({
    permission: 'reports.view',
    schema: viewQuery('content-index', { framework_id: q.string(120).optional() }),
    run: async (ctx, input) => {
      const frameworkId = input.framework_id ?? 'gri'
      return ctx.sql`
        WITH scope AS (
          SELECT
            gri_code,
            line_item,
            MIN(section)         AS section,
            MIN(subsection)      AS subsection,
            MIN(unit)            AS unit,
            MIN(reporting_scope) AS reporting_scope,
            MIN(to_jsonb(questionnaire_item) ->> 'line_item_zh')  AS line_item_zh,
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
          WHERE qa.org_id = ${ctx.orgId} AND qa.framework_id = ${frameworkId}
          GROUP BY qi.gri_code, qi.line_item
        )
        SELECT
          (s.gri_code || '|' || s.line_item) AS id,
          s.gri_code, s.line_item, s.line_item_zh, s.section, s.subsection, s.section_zh, s.subsection_zh, s.unit, s.reporting_scope,
          COALESCE(a.total, 0)     AS total,
          COALESCE(a.approved, 0)  AS approved,
          COALESCE(a.in_review, 0) AS in_review,
          CASE
            WHEN a.total IS NULL OR a.total = 0         THEN 'omitted'
            WHEN a.approved = a.total AND a.total > 0   THEN 'fully'
            WHEN a.approved > 0 OR a.in_review > 0      THEN 'partially'
            ELSE 'omitted'
          END AS status,
          a.any_response_type AS response_type
        FROM scope s
        LEFT JOIN agg a ON a.gri_code = s.gri_code AND a.line_item = s.line_item
        ORDER BY s.gri_code, s.line_item
      `
    },
  }),
}

export const actions = {
  'enable-framework': orgAction({
    permission: 'admin.org',
    schema: enableFrameworkBody,
    run: async (ctx, b) => {
      // Frameworks are licensed per organisation at provisioning (NULL = the whole catalogue).
      const lic = (await ctx.db`SELECT licensed_frameworks FROM organisations WHERE id = ${ctx.orgId}`) as Array<{
        licensed_frameworks: string[] | null
      }>
      const licensed = lic[0]?.licensed_frameworks
      if (licensed && !licensed.includes(b.framework_id)) {
        throw new AppError(403, 'framework_not_licensed', { details: { framework_id: b.framework_id } })
      }
      await ctx.sql`
        INSERT INTO org_framework_enablement (org_id, framework_id, enabled, enabled_by)
        VALUES (${ctx.orgId}, ${b.framework_id}, true, ${ctx.principal.sub})
        ON CONFLICT (org_id, framework_id) DO UPDATE SET enabled = true, enabled_at = now(), enabled_by = EXCLUDED.enabled_by
      `
      return { ok: true }
    },
  }),

  'disable-framework': orgAction({
    permission: 'admin.org',
    schema: disableFrameworkBody,
    run: async (ctx, b) => {
      await ctx.sql`UPDATE org_framework_enablement SET enabled = false WHERE org_id = ${ctx.orgId} AND framework_id = ${b.framework_id}`
      return { ok: true }
    },
  }),

  /** The caller's framework-selector choice, kept across sessions and devices. */
  'set-preferred-framework': orgAction({
    permission: 'member',
    schema: setPreferredFrameworkBody,
    run: async (ctx, b) => {
      await ctx.db`UPDATE users SET preferred_framework_id = ${b.framework_id} WHERE id = ${ctx.principal.sub} AND org_id = ${ctx.orgId}`
      return { ok: true }
    },
  }),
}
