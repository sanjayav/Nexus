/**
 * Questionnaire reference data: the disclosure standard, the question picker
 * and the historical-reference panel of the data-entry sidebar. *_zh columns
 * are read via to_jsonb(row), so they are NULL (not an error) on a database
 * without them.
 */
import { AppError } from '../../http/errors.js'
import { q } from '../../http/validate.js'
import { callerScope } from '../../collection/collection.js'
import { orgAction, viewQuery, VIEW } from '../kit.js'

const STANDARD_COLUMNS = `gri_code, line_item,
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
  COUNT(*)::int AS cells`

interface ItemMeta {
  id: string
  gri_code: string
  line_item: string
  line_item_zh: string | null
  unit: string | null
  section: string | null
  subsection: string | null
  section_zh: string | null
  subsection_zh: string | null
  reporting_scope: string | null
  target_fy2026: number | null
  definition: string | null
  calc_method: string | null
  cadence: string | null
  data_owner_role: string | null
  reviewer_role: string | null
  approver_role: string | null
}

export const views = {
  /** One row per disclosure with its definition, calculation method, cadence and ownership chain. */
  'disclosure-standard': orgAction({
    permission: VIEW,
    schema: viewQuery('disclosure-standard', { framework_id: q.string(120).optional() }),
    run: async (ctx, input) =>
      input.framework_id
        ? ctx.sql.query(
            `SELECT ${STANDARD_COLUMNS} FROM questionnaire_item WHERE framework_id = $1
           GROUP BY gri_code, line_item ORDER BY MIN(section), gri_code, line_item`,
            [input.framework_id],
          )
        : ctx.sql.query(
            `SELECT ${STANDARD_COLUMNS} FROM questionnaire_item
           GROUP BY gri_code, line_item ORDER BY MIN(framework_id), MIN(section), gri_code, line_item`,
            [],
          ),
  }),

  /**
   * Question picker: one row per (gri_code, line_item). questionnaire_item
   * keeps a row per cell; DISTINCT ON keeps the first id of each pair so the
   * client has a stable id for add-assignment.
   */
  questions: orgAction({
    permission: VIEW,
    schema: viewQuery('questions', { framework_id: q.string(120).optional() }),
    run: async (ctx, input) => ctx.sql`
      SELECT DISTINCT ON (gri_code, line_item)
             id, section, subsection, gri_code, line_item, unit, scope_split,
             default_workflow_role, entry_mode_default, target_fy2026, footnote_refs, reporting_scope, framework_id,
             to_jsonb(questionnaire_item) ->> 'line_item_zh' AS line_item_zh,
             to_jsonb(questionnaire_item) ->> 'section_zh' AS section_zh,
             to_jsonb(questionnaire_item) ->> 'subsection_zh' AS subsection_zh
      FROM questionnaire_item
      WHERE framework_id = ${input.framework_id ?? 'gri'}
      ORDER BY gri_code, line_item, id
    `,
  }),

  /** Item metadata, its history, and (with entity_id) the values of peer units for the same code. */
  'historical-reference': orgAction({
    permission: 'data.view',
    schema: viewQuery('historical-reference', { questionnaire_item_id: q.uuid(), entity_id: q.uuid().optional() }),
    run: async (ctx, input) => {
      const { sql, orgId } = ctx
      const metaRows = (await sql`
        SELECT id, gri_code, line_item, unit, section, subsection, reporting_scope, target_fy2026,
               definition, calc_method, cadence, data_owner_role, reviewer_role, approver_role,
               to_jsonb(questionnaire_item) ->> 'line_item_zh' AS line_item_zh,
               to_jsonb(questionnaire_item) ->> 'section_zh' AS section_zh,
               to_jsonb(questionnaire_item) ->> 'subsection_zh' AS subsection_zh
        FROM questionnaire_item WHERE id = ${input.questionnaire_item_id}
      `) as ItemMeta[]
      const meta = metaRows[0]
      if (!meta) throw new AppError(404, 'questionnaire_item_not_found')
      const history = (await sql`
        SELECT year, value, source_report, confidence_score
        FROM historical_value
        WHERE questionnaire_item_id = ${input.questionnaire_item_id}
        ORDER BY year ASC
      `) as Array<{ year: number; value: string; source_report: string | null; confidence_score: string | null }>
      // Peer units: only those inside the caller's data scope (an entity-scoped
      // contributor compares with units of their own subtree, not the whole group).
      const scope = input.entity_id ? await callerScope(ctx) : null
      const peers =
        input.entity_id && scope
          ? ((await sql`
            SELECT qa.entity_id, oe.name AS entity_name, qa.value::float AS value
            FROM question_assignments qa
            JOIN org_entities oe ON oe.id = qa.entity_id
            WHERE qa.org_id = ${orgId}
              AND qa.gri_code = ${meta.gri_code}
              AND qa.status IN ('approved','reviewed','submitted')
              AND qa.entity_id != ${input.entity_id}
              AND qa.value IS NOT NULL
              AND qa.response_type != 'narrative'
              AND (${scope.orgWide}::boolean OR qa.entity_id = ANY(${[...scope.entityIds]}::uuid[]))
          `) as Array<{ entity_id: string; entity_name: string; value: number }>)
          : []
      return {
        meta,
        history: history.map((h) => ({
          year: h.year,
          value: Number(h.value),
          source_report: h.source_report,
          confidence_score: h.confidence_score ? Number(h.confidence_score) : null,
        })),
        peers,
      }
    },
  }),
}
