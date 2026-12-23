/**
 * Queries behind the AI endpoints (/api/ai/*): grounding data the model is
 * given, and the audit / cache rows its answers are stored in. Region tables
 * take the organisation's region client; `organisations` takes the primary
 * client. Every tenant query is filtered on the organisation passed in —
 * legacy data_value rows through the owner predicate of
 * server/tenancy/tenancy.ts (DATA_VALUE_OWNER_EXPR). Typed rows only; no
 * request objects.
 */
import { createHash } from 'node:crypto'
import type { Sql } from '../platform/db.js'
import type { EfCandidate, GapAnalysisResult } from './claude.js'

// ── Organisation grounding (control plane) ──────────────────────────────────

export interface OrgGrounding {
  name: string
  industry: string | null
  country: string | null
}

export async function orgGrounding(db: Sql, orgId: string): Promise<OrgGrounding | undefined> {
  const rows = (await db`
    SELECT name, industry, country FROM organisations WHERE id = ${orgId} LIMIT 1
  `) as OrgGrounding[]
  return rows.at(0)
}

// ── Narrative drafts ────────────────────────────────────────────────────────

/** The organisation's most recent reporting year (any framework), or null before the first period exists. */
export async function latestReportingYear(sql: Sql, orgId: string): Promise<number | null> {
  const rows = (await sql`
    SELECT MAX(year)::int AS year FROM reporting_periods WHERE org_id = ${orgId}
  `) as Array<{ year: number | null }>
  return rows.at(0)?.year ?? null
}

export interface DisclosureRef {
  id: string
  framework_id: string | null
  section: string
  subsection: string
  gri_code: string
  line_item: string
  line_item_zh: string | null
}

/** One framework requirement (reference data, shared by every tenant). */
export async function questionnaireItem(sql: Sql, itemId: string): Promise<DisclosureRef | undefined> {
  const rows = (await sql`
    SELECT id, to_jsonb(questionnaire_item) ->> 'framework_id' AS framework_id, section, subsection, gri_code, line_item,
           to_jsonb(questionnaire_item) ->> 'line_item_zh' AS line_item_zh
      FROM questionnaire_item WHERE id = ${itemId} LIMIT 1
  `) as DisclosureRef[]
  return rows.at(0)
}

/** LIKE pattern that matches `text` literally (%, _ and \ escaped) anywhere in the column. */
export function containsPattern(text: string): string {
  return `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`
}

/**
 * Disclosure codes of a named section: items whose section, subsection, code
 * or line item contains the text (literal match, case-insensitive), optionally
 * within one framework. ≤ 400 codes.
 */
export async function sectionDisclosureCodes(sql: Sql, section: string, frameworkId: string | null): Promise<string[]> {
  const like = containsPattern(section.trim())
  const rows = (await sql`
    SELECT DISTINCT gri_code
      FROM questionnaire_item qi
     WHERE (${frameworkId}::text IS NULL OR to_jsonb(qi) ->> 'framework_id' = ${frameworkId}::text)
       AND (qi.section ILIKE ${like} OR qi.subsection ILIKE ${like} OR qi.line_item ILIKE ${like}
            OR ${section.trim()} ILIKE '%' || qi.gri_code || '%'
            OR COALESCE(to_jsonb(qi) ->> 'section_zh', '') ILIKE ${like}
            OR COALESCE(to_jsonb(qi) ->> 'line_item_zh', '') ILIKE ${like})
     LIMIT 400
  `) as Array<{ gri_code: string }>
  return rows.map((r) => r.gri_code)
}

/** questionnaire item of each assignment (for deep links to the entry page), scoped to the organisation. */
export async function assignmentQuestionIds(
  sql: Sql,
  orgId: string,
  assignmentIds: string[],
): Promise<Map<string, string>> {
  if (assignmentIds.length === 0) return new Map()
  const rows = (await sql`
    SELECT id, questionnaire_item_id FROM question_assignments
     WHERE org_id = ${orgId} AND id = ANY(${assignmentIds}::uuid[]) AND questionnaire_item_id IS NOT NULL
  `) as Array<{ id: string; questionnaire_item_id: string }>
  return new Map(rows.map((r) => [r.id, r.questionnaire_item_id]))
}

export interface DraftRecord {
  orgId: string
  userId: string | null
  action: string
  frameworkId: string | null
  section: string | null
  questionnaireItemId: string | null
  reportingYear: number | null
  entityId: string | null
  text: string
  segments: unknown
  citations: unknown
  unverified: unknown
  model: string
  provider: string
  locale: string
  tokensIn: number
  tokensOut: number
}

/** Stores a draft so it can be inserted by id and its provenance kept; returns the id. */
export async function insertDraft(sql: Sql, d: DraftRecord): Promise<string | null> {
  const rows = (await sql`
    INSERT INTO ai_drafts
      (org_id, user_id, action, framework_id, section, questionnaire_item_id, reporting_year, entity_id,
       body, segments, citations, unverified_numerals, model, provider, locale, tokens_in, tokens_out)
    VALUES
      (${d.orgId}, ${d.userId}, ${d.action}, ${d.frameworkId}, ${d.section}, ${d.questionnaireItemId},
       ${d.reportingYear}, ${d.entityId}, ${d.text}, ${JSON.stringify(d.segments)}::jsonb,
       ${JSON.stringify(d.citations)}::jsonb, ${JSON.stringify(d.unverified)}::jsonb,
       ${d.model}, ${d.provider}, ${d.locale}, ${d.tokensIn}, ${d.tokensOut})
    RETURNING id
  `) as Array<{ id: string }>
  return rows.at(0)?.id ?? null
}

export interface StoredDraft {
  id: string
  action: string
  body: string
  segments: unknown
  citations: unknown
  model: string | null
  provider: string | null
  locale: string | null
}

/** A stored draft of the organisation, or undefined (a foreign id behaves like a missing one). */
export async function findDraft(
  sql: Sql,
  orgId: string,
  userId: string | null,
  draftId: string,
): Promise<StoredDraft | undefined> {
  // A draft belongs to the person who asked for it: a draft id is not a capability for colleagues.
  if (!userId) return undefined
  const rows = (await sql`
    SELECT id, action, body, segments, citations, model, provider, locale
      FROM ai_drafts WHERE id = ${draftId} AND org_id = ${orgId} AND user_id = ${userId} LIMIT 1
  `) as StoredDraft[]
  return rows.at(0)
}

export interface SectionBodyRow {
  report_id: string
  revision: number
  body: { v: number; blocks: Array<{ id: string; type: string; runs: unknown[] }> } | null
}

/** A report section's current body and revision, scoped to the organisation. */
export async function reportSectionBody(
  sql: Sql,
  orgId: string,
  sectionId: string,
): Promise<SectionBodyRow | undefined> {
  const rows = (await sql`
    SELECT report_id, revision, body FROM report_sections WHERE id = ${sectionId} AND org_id = ${orgId} LIMIT 1
  `) as SectionBodyRow[]
  return rows.at(0)
}

/** Records where a draft was inserted: the blocks that hold AI-generated text. */
export async function insertDraftInsertion(
  sql: Sql,
  i: { orgId: string; draftId: string; sectionId: string; blockIds: string[]; userId: string | null },
): Promise<void> {
  await sql`
    INSERT INTO ai_draft_insertions (org_id, draft_id, section_id, block_ids, inserted_by)
    VALUES (${i.orgId}, ${i.draftId}, ${i.sectionId}, ${i.blockIds}::text[], ${i.userId})
  `
}

export interface ProvenanceRow {
  block_id: string
  draft_id: string
  action: string
  provider: string | null
  model: string | null
  inserted_at: string | Date
  inserted_by_name: string | null
}

/** AI-generated blocks of a section (one row per block), newest insertion first. */
export async function sectionProvenance(sql: Sql, orgId: string, sectionId: string): Promise<ProvenanceRow[]> {
  return (await sql`
    SELECT b.block_id, i.draft_id, d.action, d.provider, d.model, i.inserted_at, u.name AS inserted_by_name
      FROM ai_draft_insertions i
      JOIN ai_drafts d ON d.id = i.draft_id
      CROSS JOIN LATERAL unnest(i.block_ids) AS b(block_id)
      LEFT JOIN users u ON u.id = i.inserted_by
     WHERE i.org_id = ${orgId} AND i.section_id = ${sectionId}
     ORDER BY i.inserted_at DESC
  `) as ProvenanceRow[]
}

// ── Value explanation and review summary ────────────────────────────────────

export interface HistoryPoint {
  year: number
  value: number
}

/** Prior-year values of a disclosure (reference history), oldest first. */
export async function itemHistory(sql: Sql, itemId: string): Promise<HistoryPoint[]> {
  return (await sql`
    SELECT year, value::float AS value FROM historical_value
     WHERE questionnaire_item_id = ${itemId} AND value IS NOT NULL
     ORDER BY year ASC
  `) as HistoryPoint[]
}

export interface EvidenceMeta {
  id: string
  filename: string
  file_type: string | null
  file_size: number | null
  uploaded_at: string | Date
  uploaded_by_name: string | null
}

/** Metadata of the evidence attached to an assignment (never the bytes). */
export async function assignmentEvidence(sql: Sql, orgId: string, assignmentId: string): Promise<EvidenceMeta[]> {
  return (await sql`
    SELECT e.id, e.filename, e.file_type, e.file_size, e.uploaded_at, u.name AS uploaded_by_name
      FROM evidence e
      LEFT JOIN users u ON u.id = e.uploaded_by
     WHERE e.assignment_id = ${assignmentId} AND e.org_id = ${orgId}
     ORDER BY e.uploaded_at DESC
     LIMIT 50
  `) as EvidenceMeta[]
}

export interface StoredReviewSummary {
  summary: unknown
  model: string | null
  provider: string | null
  tokens_in: number | null
  tokens_out: number | null
  created_at: string | Date
}

/** The stored summary of one assignment version in one language. */
export async function findReviewSummary(
  sql: Sql,
  k: { orgId: string; assignmentId: string; rowVersion: number; locale: string },
): Promise<StoredReviewSummary | undefined> {
  const rows = (await sql`
    SELECT summary, model, provider, tokens_in, tokens_out, created_at
      FROM ai_review_summaries
     WHERE org_id = ${k.orgId} AND assignment_id = ${k.assignmentId}
       AND row_version = ${k.rowVersion} AND locale = ${k.locale}
     LIMIT 1
  `) as StoredReviewSummary[]
  return rows.at(0)
}

/** Stores (or replaces, on regenerate) the summary of one assignment version in one language. */
export async function saveReviewSummary(
  sql: Sql,
  r: {
    orgId: string
    assignmentId: string
    rowVersion: number
    locale: string
    summary: unknown
    model: string
    provider: string
    tokensIn: number
    tokensOut: number
    userId: string | null
  },
): Promise<void> {
  await sql`
    INSERT INTO ai_review_summaries
      (org_id, assignment_id, row_version, locale, summary, model, provider, tokens_in, tokens_out, created_by)
    VALUES
      (${r.orgId}, ${r.assignmentId}, ${r.rowVersion}, ${r.locale}, ${JSON.stringify(r.summary)}::jsonb,
       ${r.model}, ${r.provider}, ${r.tokensIn}, ${r.tokensOut}, ${r.userId})
    ON CONFLICT (assignment_id, row_version, locale) DO UPDATE
      SET summary = EXCLUDED.summary, model = EXCLUDED.model, provider = EXCLUDED.provider,
          tokens_in = EXCLUDED.tokens_in, tokens_out = EXCLUDED.tokens_out,
          created_by = EXCLUDED.created_by, created_at = now()
  `
}

// ── Emission-factor matching ────────────────────────────────────────────────

/** A library factor offered to the model, as returned to the caller. */
export interface EfMatchCandidate extends EfCandidate {
  source_version: string | null
  valid_from: string
  valid_to: string | null
  co2_per_unit: number | string | null
  ch4_per_unit: number | string | null
  n2o_per_unit: number | string | null
}

/**
 * Up to 50 active candidates of one scope (optional category), the asked
 * region first and GLOBAL as fallback.
 */
export async function efMatchCandidates(
  sql: Sql,
  orgId: string,
  f: { scope: number; category: string | null; region: string | null },
): Promise<EfMatchCandidate[]> {
  return (await sql`
    SELECT id, scope, category, subcategory, fuel_or_activity, region, unit,
           co2e_per_unit, co2_per_unit, ch4_per_unit, n2o_per_unit,
           source, source_version, valid_from, valid_to, notes
    FROM emission_factors
    WHERE scope = ${f.scope}::int
      AND (org_id IS NULL OR org_id = ${orgId})
      AND COALESCE(is_active, true) = true
      AND (${f.category}::text IS NULL OR category = ${f.category}::text)
      AND (${f.region}::text IS NULL OR region = ${f.region}::text OR region = 'GLOBAL')
    ORDER BY
      CASE WHEN ${f.region}::text IS NULL THEN 0 WHEN region = ${f.region}::text THEN 0 ELSE 1 END,
      category, fuel_or_activity
    LIMIT 50
  `) as EfMatchCandidate[]
}

export interface EfMatchRecord {
  orgId: string
  vendorName: string
  spendCategory: string | null
  region: string | null
  spendAmount: number | null
  spendCurrency: string | null
  recommendedEfId: string
  confidence: number
  alternates: unknown[]
  reasoning: string
  model: string
  tokensIn: number | null
  tokensOut: number | null
  cachedTokens: number | null
}

/** Stores a suggestion for audit and quality scoring; returns its id. */
export async function insertEfMatch(sql: Sql, m: EfMatchRecord): Promise<string | null> {
  const rows = (await sql`
    INSERT INTO ai_ef_matches
      (org_id, vendor_name, spend_category, region, spend_amount, spend_currency,
       recommended_ef_id, recommended_ef_confidence, alternates, reasoning,
       model, tokens_in, tokens_out, cached_tokens)
    VALUES
      (${m.orgId}, ${m.vendorName}, ${m.spendCategory}, ${m.region},
       ${m.spendAmount}, ${m.spendCurrency},
       ${m.recommendedEfId}, ${m.confidence},
       ${JSON.stringify(m.alternates)}::jsonb,
       ${m.reasoning},
       ${m.model}, ${m.tokensIn}, ${m.tokensOut}, ${m.cachedTokens})
    RETURNING id
  `) as Array<{ id: string }>
  return rows.at(0)?.id ?? null
}

/** Marks a suggestion accepted by the user; undefined when it is not the organisation's. */
export async function acceptEfMatch(
  sql: Sql,
  orgId: string,
  matchId: string,
  userId: string | null,
): Promise<{ id: string; accepted_at: string } | undefined> {
  const rows = (await sql`
    UPDATE ai_ef_matches
    SET accepted = true,
        accepted_by = ${userId},
        accepted_at = now()
    WHERE id = ${matchId} AND org_id = ${orgId}
    RETURNING id, accepted_at
  `) as Array<{ id: string; accepted_at: string }>
  return rows.at(0)
}

// ── Evidence extraction ─────────────────────────────────────────────────────

export interface ExtractableEvidence {
  id: string
  filename: string
  file_type: string | null
  file_bytes: Buffer | Uint8Array | null
  storage_path: string | null
}

/** An evidence file of the organisation (assignment evidence by org_id, legacy files by their data_value owner). */
export async function orgEvidenceFile(
  sql: Sql,
  orgId: string,
  evidenceId: string,
): Promise<ExtractableEvidence | undefined> {
  const rows = (await sql`
    SELECT e.id, e.filename, e.file_type, e.file_bytes, e.storage_path
    FROM evidence e
    LEFT JOIN data_value dv ON dv.id = e.data_value_id
    LEFT JOIN reporting_year ry ON ry.id = dv.reporting_year_id
    LEFT JOIN users eu ON eu.id = dv.entered_by
    WHERE e.id = ${evidenceId}
      AND (e.org_id = ${orgId}
           OR (e.org_id IS NULL AND COALESCE((to_jsonb(dv) ->> 'org_id')::uuid, eu.org_id, ry.organisation_id) = ${orgId}))
    LIMIT 1
  `) as ExtractableEvidence[]
  return rows.at(0)
}

export interface ExtractionRecord {
  evidenceId: string
  questionnaireItemId: string | null
  value: number
  unit: string | null
  period: string | null
  supplier: string | null
  raw: unknown
  confidence: number
  tokensIn: number
  tokensOut: number
  cachedTokens: number
  model: string
}

/** Stores an extraction for audit; returns its id. */
export async function insertExtraction(sql: Sql, x: ExtractionRecord): Promise<string | null> {
  const rows = (await sql`
    INSERT INTO ai_extractions
      (evidence_id, questionnaire_item_id, extracted_value, extracted_unit,
       extracted_period, extracted_supplier, raw_response, confidence,
       tokens_in, tokens_out, cached_tokens, model)
    VALUES
      (${x.evidenceId}, ${x.questionnaireItemId},
       ${x.value}, ${x.unit},
       ${x.period}, ${x.supplier},
       ${JSON.stringify(x.raw)}::jsonb, ${x.confidence},
       ${x.tokensIn}, ${x.tokensOut},
       ${x.cachedTokens}, ${x.model})
    RETURNING id
  `) as Array<{ id: string }>
  return rows.at(0)?.id ?? null
}

/** True when the extraction's evidence belongs to the organisation. */
export async function extractionBelongsToOrg(sql: Sql, orgId: string, extractionId: string): Promise<boolean> {
  const rows = (await sql`
    SELECT ax.id
    FROM ai_extractions ax
    LEFT JOIN evidence e ON e.id = ax.evidence_id
    LEFT JOIN data_value dv ON dv.id = e.data_value_id
    LEFT JOIN reporting_year ry ON ry.id = dv.reporting_year_id
    LEFT JOIN users eu ON eu.id = dv.entered_by
    WHERE ax.id = ${extractionId}
      AND (e.org_id = ${orgId}
           OR (e.org_id IS NULL AND COALESCE((to_jsonb(dv) ->> 'org_id')::uuid, eu.org_id, ry.organisation_id) = ${orgId}))
    LIMIT 1
  `) as Array<{ id: string }>
  return rows.length > 0
}

/** Accepts an extraction and links it to an assignment of the organisation; false when the assignment is not theirs. */
export async function acceptExtraction(
  sql: Sql,
  orgId: string,
  a: { extractionId: string; assignmentId: string; userId: string | null },
): Promise<boolean> {
  const rows = (await sql`
    UPDATE ai_extractions
    SET accepted = true, accepted_by = ${a.userId}, accepted_at = now(), assignment_id = ${a.assignmentId}
    WHERE id = ${a.extractionId}
      AND EXISTS (SELECT 1 FROM question_assignments qa WHERE qa.id = ${a.assignmentId} AND qa.org_id = ${orgId})
    RETURNING id
  `) as Array<{ id: string }>
  return rows.length > 0
}

// ── Gap analysis ────────────────────────────────────────────────────────────

export interface CachedGapAnalysis {
  id: string
  summary: string | null
  missing_count: number | null
  raw_response: GapAnalysisResult | null
  model: string | null
  tokens_in: number | null
  tokens_out: number | null
  cached_tokens: number | null
  created_at: string
}

/**
 * Cache key of a gap-analysis question: the question (case and whitespace
 * normalised) and the scope hint. Two different questions never share an answer.
 */
export function gapQuestionHash(question: string, scope: string | undefined): string {
  const normalised = question.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim()
  return createHash('sha256')
    .update(`${scope ?? 'gaps'}\n${normalised}`)
    .digest('hex')
}

/**
 * Newest analysis for (org, framework, year, locale, question) younger than
 * `ttlMinutes`; NULL locale counts as 'en'. Rows stored before the question
 * was part of the key have no hash and never match.
 */
export async function recentGapAnalysis(
  sql: Sql,
  k: {
    orgId: string
    frameworkId: string
    reportingYear: number
    locale: string
    questionHash: string
    ttlMinutes: number
  },
): Promise<CachedGapAnalysis | undefined> {
  const rows = (await sql`
    SELECT g.id, g.summary, g.missing_count, g.raw_response, g.model,
           g.tokens_in, g.tokens_out, g.cached_tokens, g.created_at
    FROM ai_gap_analyses g
    WHERE g.org_id = ${k.orgId}
      AND g.framework_id = ${k.frameworkId}
      AND g.reporting_year = ${k.reportingYear}
      AND COALESCE(to_jsonb(g) ->> 'locale', 'en') = ${k.locale}
      AND to_jsonb(g) ->> 'question_hash' = ${k.questionHash}
      AND g.created_at > now() - (${k.ttlMinutes}::int * INTERVAL '1 minute')
    ORDER BY g.created_at DESC
    LIMIT 1
  `) as CachedGapAnalysis[]
  return rows.at(0)
}

export interface DisclosureItem {
  id: string
  gri_code: string
  line_item: string
  unit: string | null
  scope_split: string | null
  default_workflow_role: string | null
}

/** A framework's questionnaire items (≤ 500). */
export async function frameworkDisclosures(sql: Sql, frameworkId: string): Promise<DisclosureItem[]> {
  return (await sql`
    SELECT id, gri_code, line_item, unit, scope_split, default_workflow_role
    FROM questionnaire_item
    WHERE framework_id = ${frameworkId}
    ORDER BY gri_code, line_item
    LIMIT 500
  `) as DisclosureItem[]
}

export interface ItemValue {
  questionnaire_item_id: string
  value: string | number | null
  status: string | null
  evidence_count: string | number | null
}

/** The organisation's values of the year for these items, with their evidence counts. */
export async function orgItemValues(
  sql: Sql,
  orgId: string,
  reportingYear: number,
  itemIds: string[],
): Promise<ItemValue[]> {
  return (await sql`
    SELECT dv.questionnaire_item_id,
           dv.value, dv.status,
           (SELECT COUNT(*) FROM evidence ev WHERE ev.data_value_id = dv.id) AS evidence_count
    FROM data_value dv
    JOIN reporting_year ry ON ry.id = dv.reporting_year_id
    LEFT JOIN users eu ON eu.id = dv.entered_by
    WHERE COALESCE((to_jsonb(dv) ->> 'org_id')::uuid, eu.org_id, ry.organisation_id) = ${orgId}
      AND ry.year = ${reportingYear}
      AND dv.questionnaire_item_id = ANY(${itemIds}::uuid[])
  `) as ItemValue[]
}

export interface GapAnalysisRecord {
  orgId: string
  frameworkId: string
  reportingYear: number
  question: string
  summary: string
  missingCount: number
  analysis: GapAnalysisResult
  model: string
  tokensIn: number
  tokensOut: number
  cachedTokens: number
  createdBy: string | null
  locale: string
  providerId: string
  questionHash: string
}

/**
 * Stores an analysis; returns its id. `legacyColumns` writes without the
 * locale / provider / question_hash columns (databases where they are not
 * migrated; such rows are never served from the cache).
 */
export async function insertGapAnalysis(
  sql: Sql,
  g: GapAnalysisRecord,
  opts: { legacyColumns?: boolean } = {},
): Promise<string | null> {
  const rows = (
    opts.legacyColumns
      ? await sql`
        INSERT INTO ai_gap_analyses
          (org_id, framework_id, reporting_year, question,
           summary, missing_count, raw_response, model,
           tokens_in, tokens_out, cached_tokens, created_by)
        VALUES
          (${g.orgId}, ${g.frameworkId}, ${g.reportingYear}, ${g.question},
           ${g.summary}, ${g.missingCount},
           ${JSON.stringify(g.analysis)}::jsonb, ${g.model},
           ${g.tokensIn}, ${g.tokensOut},
           ${g.cachedTokens}, ${g.createdBy})
        RETURNING id
      `
      : await sql`
        INSERT INTO ai_gap_analyses
          (org_id, framework_id, reporting_year, question,
           summary, missing_count, raw_response, model,
           tokens_in, tokens_out, cached_tokens, created_by, locale, provider, question_hash)
        VALUES
          (${g.orgId}, ${g.frameworkId}, ${g.reportingYear}, ${g.question},
           ${g.summary}, ${g.missingCount},
           ${JSON.stringify(g.analysis)}::jsonb, ${g.model},
           ${g.tokensIn}, ${g.tokensOut},
           ${g.cachedTokens}, ${g.createdBy}, ${g.locale}, ${g.providerId}, ${g.questionHash})
        RETURNING id
      `
  ) as Array<{ id: string }>
  return rows.at(0)?.id ?? null
}

// ── Anomaly narration ───────────────────────────────────────────────────────

export interface AnomalyListRow {
  expected_value: unknown
  actual_value: unknown
  deviation_pct: unknown
  [column: string]: unknown
}

/** The organisation's stored anomalies (≤ 200), critical first, with facility name and narrative metadata. */
export async function listAnomalies(sql: Sql, orgId: string): Promise<AnomalyListRow[]> {
  return (await sql`
    SELECT a.id, a.facility_id, f.name AS facility_name,
           a.type, a.severity, a.title, a.description, a.scope, a.metric,
           a.expected_value, a.actual_value, a.deviation_pct, a.status,
           a.detected_at,
           a.ai_narrative, a.ai_narrative_generated_at,
           to_jsonb(a) ->> 'ai_narrative_locale' AS ai_narrative_locale
    FROM anomalies a
    LEFT JOIN facilities f ON f.id = a.facility_id
    WHERE a.org_id = ${orgId}
    ORDER BY
      CASE a.severity WHEN 'critical' THEN 0 WHEN 'warning' THEN 1 ELSE 2 END,
      a.detected_at DESC
    LIMIT 200
  `) as AnomalyListRow[]
}

export interface AnomalyRow {
  id: string
  facility_id: string | null
  severity: string | null
  title: string
  description: string | null
  scope: number | null
  metric: string | null
  expected_value: number | null
  actual_value: number | null
  deviation_pct: number | null
  detected_at: string
  ai_narrative: string | null
  ai_narrative_generated_at: string | null
  ai_narrative_model: string | null
  ai_narrative_tokens_in: number | null
  ai_narrative_tokens_out: number | null
  ai_narrative_locale: string | null
}

export async function findAnomaly(sql: Sql, orgId: string, anomalyId: string): Promise<AnomalyRow | undefined> {
  const rows = (await sql`
    SELECT id, facility_id, severity, title, description, scope, metric,
           expected_value, actual_value, deviation_pct, detected_at,
           ai_narrative, ai_narrative_generated_at, ai_narrative_model,
           ai_narrative_tokens_in, ai_narrative_tokens_out,
           to_jsonb(anomalies) ->> 'ai_narrative_locale' AS ai_narrative_locale
    FROM anomalies
    WHERE id = ${anomalyId} AND org_id = ${orgId}
    LIMIT 1
  `) as AnomalyRow[]
  return rows.at(0)
}

export interface AnomalyFacility {
  name: string
  type: string | null
  country: string | null
  production_volume: number | null
}

export async function anomalyFacility(
  sql: Sql,
  orgId: string,
  facilityId: string,
): Promise<AnomalyFacility | undefined> {
  const rows = (await sql`
    SELECT name, type, country, production_volume
    FROM facilities
    WHERE id = ${facilityId} AND org_id = ${orgId}
    LIMIT 1
  `) as AnomalyFacility[]
  return rows.at(0)
}

export interface QuarterActivity {
  period_year: number
  period_quarter: number | null
  co2e_tonnes: string | number
  activity_value: string | number
  activity_unit: string | null
  emission_factor: string | number | null
  ef_source: string | null
}

/** Activity of one facility and scope by (year, quarter), the 8 most recent quarters. */
export async function quarterlyActivity(
  sql: Sql,
  orgId: string,
  facilityId: string,
  scope: number,
): Promise<QuarterActivity[]> {
  return (await sql`
    SELECT
      period_year,
      CASE
        WHEN period_month BETWEEN 1 AND 3 THEN 1
        WHEN period_month BETWEEN 4 AND 6 THEN 2
        WHEN period_month BETWEEN 7 AND 9 THEN 3
        WHEN period_month BETWEEN 10 AND 12 THEN 4
        ELSE NULL
      END AS period_quarter,
      SUM(COALESCE(co2e_tonnes, 0)) AS co2e_tonnes,
      SUM(COALESCE(activity_value, 0)) AS activity_value,
      MAX(activity_unit) AS activity_unit,
      AVG(emission_factor) AS emission_factor,
      MAX(ef_source) AS ef_source
    FROM activity_data
    WHERE org_id = ${orgId}
      AND facility_id = ${facilityId}
      AND scope = ${scope}
    GROUP BY period_year, period_quarter
    ORDER BY period_year DESC, period_quarter DESC
    LIMIT 8
  `) as QuarterActivity[]
}

export interface AnomalyNarrative {
  text: string
  generatedAt: string
  model: string
  tokensIn: number
  tokensOut: number
  locale: string
}

/**
 * Caches a narrative on the anomaly. `legacyColumns` writes without
 * ai_narrative_locale (databases where it is not migrated).
 */
export async function saveAnomalyNarrative(
  sql: Sql,
  orgId: string,
  anomalyId: string,
  n: AnomalyNarrative,
  opts: { legacyColumns?: boolean } = {},
): Promise<void> {
  if (opts.legacyColumns) {
    await sql`
      UPDATE anomalies
      SET ai_narrative = ${n.text},
          ai_narrative_generated_at = ${n.generatedAt},
          ai_narrative_model = ${n.model},
          ai_narrative_tokens_in = ${n.tokensIn},
          ai_narrative_tokens_out = ${n.tokensOut}
      WHERE id = ${anomalyId} AND org_id = ${orgId}
    `
    return
  }
  await sql`
    UPDATE anomalies
    SET ai_narrative = ${n.text},
        ai_narrative_generated_at = ${n.generatedAt},
        ai_narrative_model = ${n.model},
        ai_narrative_tokens_in = ${n.tokensIn},
        ai_narrative_tokens_out = ${n.tokensOut},
        ai_narrative_locale = ${n.locale}
    WHERE id = ${anomalyId} AND org_id = ${orgId}
  `
}
