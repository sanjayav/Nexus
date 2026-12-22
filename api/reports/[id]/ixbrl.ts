import { defineRoute } from '../../../server/http/route.js'
import { q, query } from '../../../server/http/validate.js'
import { httpError } from '../../../server/http/errors.js'
import { describeError, log } from '../../../server/http/log.js'
import { generateIxbrl, generateIxbrlDeep, type IxbrlTag, type IxbrlMapping } from '../../../server/reports/ixbrl.js'
import { ixbrlRowsFromContent } from '../../../server/reports/render.js'
import { approvedFrameworkValues, ixbrlArtifact, versionSnapshot } from '../../../server/reports/repo.js'

/**
 * GET /api/reports/[id]/ixbrl — emits an iXBRL XHTML document for the
 * published report. Gated by `reports.publish`.
 *
 * A report published through the lifecycle (report_artifacts.report_version_id)
 * is tagged from the figures frozen in that version — the same numbers the
 * signed PDF prints. Older artefacts fall back to approved live values.
 *
 * v2: routes through the deep engine (server/reports/ixbrlTaxonomy.ts, 280+ concepts,
 * contexts + units + dimensions + schemaRefs). Falls back to the v1 14-tag
 * skeleton if the deep generation returns 0 facts (rare — happens when an
 * org has no questionnaire data at all).
 *
 * Query params:
 *   ?include-unapproved=1   include draft/submitted values (default: approved only)
 */

// Legacy v1 mapping table — kept for the no-data fallback path.
const ESRS_E1_MAPPINGS: Record<string, { concept: string; unit: string }> = {
  '305-1': { concept: 'esrs:GrossScope1GreenhouseGasEmissions', unit: 'tCO2e' },
  '305-2': { concept: 'esrs:GrossLocationBasedScope2GreenhouseGasEmissions', unit: 'tCO2e' },
  '305-3': { concept: 'esrs:GrossScope3GreenhouseGasEmissions', unit: 'tCO2e' },
  '305-4': { concept: 'esrs:GHGEmissionsIntensity', unit: 'tCO2ePerEUR' },
  '305-5': { concept: 'esrs:GHGEmissionsReductions', unit: 'tCO2e' },
  'E1-1': { concept: 'esrs:TransitionPlanForClimateChangeMitigation', unit: 'pure' },
  'E1-2': { concept: 'esrs:PoliciesRelatedToClimateChangeMitigationAndAdaptation', unit: 'pure' },
  'E1-3': { concept: 'esrs:ActionsAndResourcesInRelationToClimateChangePolicies', unit: 'pure' },
  'E1-4': { concept: 'esrs:TargetsRelatedToClimateChangeMitigationAndAdaptation', unit: 'pure' },
  'E1-5': { concept: 'esrs:EnergyConsumptionFromFossilSources', unit: 'MWh' },
  'E1-6': { concept: 'esrs:GrossScopesGreenhouseGasEmissions', unit: 'tCO2e' },
  'E1-7': { concept: 'esrs:GHGRemovalsAndGHGMitigationProjectsFinancedThroughCarbonCredits', unit: 'tCO2e' },
  'E1-8': { concept: 'esrs:InternalCarbonPricing', unit: 'EUR' },
  'E1-9': { concept: 'esrs:AnticipatedFinancialEffectsFromMaterialPhysicalAndTransitionRisks', unit: 'EUR' },
}

function slugify(s: string): string {
  return (
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'org'
  )
}

export default defineRoute({
  auth: 'session',
  methods: ['GET'],
  permission: 'reports.publish',
  query: query({
    id: q.uuid(),
    'include-unapproved': q.string(5).optional(),
    locale: q.string(16).optional(),
  }),
  handler: async (ctx) => {
    const reportId = ctx.query.id
    const orgId = ctx.orgId
    const includeUnapproved = ctx.query['include-unapproved'] === '1'
    const sql = ctx.sql

    // 1. Report metadata + org slug.
    const report = await ixbrlArtifact(sql, orgId, reportId)
    if (!report) throw httpError.notFound()
    const year = report.period_year ?? new Date().getUTCFullYear()
    // Same language as the published PDF (?locale= overrides).
    const locale = ctx.query.locale ?? report.locale

    // 2. Deep engine first. Frozen figures when the artefact has a version.
    let frozenRows: ReturnType<typeof ixbrlRowsFromContent> | undefined
    if (report.report_version_id) {
      const snapshot = await versionSnapshot(sql, orgId, report.report_version_id)
      if (snapshot) frozenRows = ixbrlRowsFromContent(snapshot)
    }
    let deepResult: Awaited<ReturnType<typeof generateIxbrlDeep>> | null = null
    try {
      deepResult = await generateIxbrlDeep({
        rows: frozenRows,
        orgId,
        reportingYear: year,
        frameworkIds: report.framework_id ? [report.framework_id] : [],
        approvedOnly: !includeUnapproved,
        locale,
      })
    } catch (err: unknown) {
      // Deep engine failed (e.g. a stale schema) — fall through to the v1 skeleton.
      log.warn('ixbrl deep engine failed; using v1 skeleton', {
        requestId: ctx.requestId,
        reportId,
        ...describeError(err),
      })
    }

    const filename = `${slugify(report.org_slug ?? 'org')}-${year}-esrs.xhtml`

    // A versioned artefact never falls back to live values.
    if (deepResult && (deepResult.concepts > 0 || frozenRows)) {
      return ctx.send.file({
        bytes: deepResult.xhtml,
        contentType: 'application/xhtml+xml',
        filename,
        headers: {
          'X-Ixbrl-Engine': 'deep-v2',
          'X-Ixbrl-Concepts': String(deepResult.concepts),
          'X-Ixbrl-Contexts': String(deepResult.contexts),
          'X-Ixbrl-Units': String(deepResult.units),
          'X-Ixbrl-Warnings': String(deepResult.warnings.length),
        },
      })
    }

    // 3. v1 skeleton — keeps the endpoint useful when the deep path returns
    // no facts (no data, no taxonomy match, schema not migrated).
    const values = await approvedFrameworkValues(sql, orgId, report.framework_id)

    const contextRef = `FY${year}`
    const tags: Record<string, IxbrlTag> = {}
    const mappings: IxbrlMapping[] = []

    for (const v of values) {
      const mapKey = ESRS_E1_MAPPINGS[v.gri_code]
        ? v.gri_code
        : Object.keys(ESRS_E1_MAPPINGS).find((k) => v.gri_code.startsWith(k))
      const m = mapKey ? ESRS_E1_MAPPINGS[mapKey] : undefined
      if (!m || v.value == null) continue
      tags[v.questionnaire_item_id] = {
        conceptName: m.concept,
        value: v.value,
        unit: v.unit ?? m.unit,
        contextRef,
        decimals: 0,
      }
      mappings.push({ questionnaireItemId: v.questionnaire_item_id, conceptName: m.concept, unit: m.unit })
    }

    const xhtml = await generateIxbrl(report.id, mappings, tags, locale)
    return ctx.send.file({
      bytes: xhtml,
      contentType: 'application/xhtml+xml',
      filename,
      headers: { 'X-Ixbrl-Engine': 'v1-fallback', 'X-Ixbrl-Mappings': String(mappings.length) },
    })
  },
})
