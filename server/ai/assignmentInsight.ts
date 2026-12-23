/**
 * "Explain this value" and the review summary: what the model is told about
 * one assignment, and how its answer is turned into a response.
 *
 * Both features work from the same list of FACTS assembled here from stored
 * data: the value, the prior-year value and the change (computed here, not by
 * the model), the rule-based checks (server/analytics/anomalies.ts), the
 * evidence metadata, the contributor's comment and the current approval. Each
 * fact has a citation key; the model refers to facts by key and may not
 * introduce figures of its own (server/ai/numerals.ts checks the result).
 */
import type { SessionContext } from '../http/context.js'
import { t, type Locale } from '../i18n/messages.js'
import { visibleAssignment } from '../workflow/access.js'
import { listApprovalsForAssignment } from '../collection/approvedValues.js'
import { detectAnomaliesForAssignment, type Anomaly } from '../analytics/anomalies.js'
import { toDecimalString, formatCitedValue } from '../../shared/reports/format.js'
import type { AiCitation, AiNumeralCheck, AiReviewSummaryResponse } from '../../shared/contracts/ai.js'
import type { LlmJsonSpec, LlmProvider, LlmResult } from './providers/types.js'
import { explainValueSystemPrompt, reviewSummarySystemPrompt, untrusted } from './prompts.js'
import { checkNumerals } from './numerals.js'
import { assignmentEvidence, itemHistory } from './repo.js'

export interface Fact {
  key: string
  /** The line the model reads. */
  line: string
}

export type ReviewFacts = AiReviewSummaryResponse['facts']

export interface AssignmentFacts {
  assignmentId: string
  rowVersion: number
  facts: Fact[]
  citations: Map<string, AiCitation>
  computed: ReviewFacts
}

const iso = (v: unknown): string | null => (v instanceof Date ? v.toISOString() : typeof v === 'string' ? v : null)
/** A database text column as a string ('' for null). */
const str = (v: unknown): string => (typeof v === 'string' ? v : '')

/** Everything stored about one assignment that the caller may see, or null when it is not visible to them. */
export async function loadAssignmentFacts(
  ctx: SessionContext,
  assignmentId: string,
  locale: Locale,
): Promise<AssignmentFacts | null> {
  const row = await visibleAssignment(ctx.sql, ctx.principal, assignmentId)
  if (!row) return null
  const r = row as Record<string, unknown> & { id: string; status: string; row_version: number }
  const questionId = typeof r.question_id === 'string' ? r.question_id : null
  const [history, evidence, approvals, entityRows] = await Promise.all([
    questionId ? itemHistory(ctx.sql, questionId) : Promise.resolve([]),
    assignmentEvidence(ctx.sql, ctx.orgId, r.id),
    listApprovalsForAssignment(ctx.sql, ctx.orgId, r.id),
    typeof r.entity_id === 'string'
      ? (ctx.sql`SELECT name FROM org_entities WHERE id = ${r.entity_id} AND org_id = ${ctx.orgId}` as unknown as Promise<
          Array<{ name: string }>
        >)
      : Promise.resolve([] as Array<{ name: string }>),
  ])
  const entity = entityRows.at(0)?.name ?? null
  const lang = locale === 'zh' ? 'zh' : 'en'
  const code = str(r.gri_code)
  const title =
    locale === 'zh' && typeof r.line_item_zh === 'string' && r.line_item_zh ? r.line_item_zh : str(r.line_item)
  const unit = (r.unit as string | null) ?? null
  const valueText = toDecimalString(r.value)
  const numeric = valueText == null ? null : Number(valueText)
  const href = questionId
    ? `/data/entry/${encodeURIComponent(questionId)}?assignment=${encodeURIComponent(r.id)}`
    : '/my-tasks'
  const subject = `${code} ${title}${entity ? ` (${entity})` : ''}`

  const facts: Fact[] = []
  const citations = new Map<string, AiCitation>()
  const add = (line: string, citation: Omit<AiCitation, 'key'>): string => {
    const key = `c${facts.length + 1}`
    facts.push({ key, line: `[${key}] ${line}` })
    citations.set(key, { key, ...citation })
    return key
  }
  const base = { href, code, entity }

  if (valueText != null) {
    add(`${t(locale, 'ai.fact.value')}: ${formatCitedValue(valueText, unit, lang)} — ${subject}`, {
      kind: 'assignment',
      id: r.id,
      label: subject,
      value: valueText,
      unit,
      ...base,
    })
  } else if (typeof r.narrative_body === 'string' && r.narrative_body.trim()) {
    add(`${t(locale, 'ai.fact.narrative')} — ${subject}: ${untrusted(r.narrative_body, 4000)}`, {
      kind: 'assignment',
      id: r.id,
      label: subject,
      ...base,
    })
  }
  add(`${t(locale, 'ai.fact.status')}: ${t(locale, `ai.status.${r.status}`)}`, {
    kind: 'assignment',
    id: `${r.id}:status`,
    label: `${t(locale, 'ai.fact.status')}: ${t(locale, `ai.status.${r.status}`)}`,
    ...base,
  })
  if (typeof r.used_mode === 'string' && r.used_mode) {
    add(`${t(locale, 'ai.fact.entry_mode')}: ${r.used_mode}`, {
      kind: 'assignment',
      id: `${r.id}:mode`,
      label: `${t(locale, 'ai.fact.entry_mode')}: ${r.used_mode}`,
      ...base,
    })
  }

  const prior = history.at(-1) ?? null
  let deltaPct: number | null = null
  if (prior) {
    const priorText = toDecimalString(prior.value) ?? String(prior.value)
    add(`${t(locale, 'ai.fact.prior', { year: prior.year })}: ${formatCitedValue(priorText, unit, lang)}`, {
      kind: 'history',
      id: `${questionId ?? r.id}:${prior.year}`,
      label: `${subject}, ${prior.year}`,
      value: priorText,
      unit,
      year: prior.year,
      ...base,
    })
    if (numeric != null && prior.value !== 0) {
      deltaPct = Number((((numeric - prior.value) / Math.abs(prior.value)) * 100).toFixed(1))
      const signed = `${deltaPct > 0 ? '+' : ''}${deltaPct}%`
      add(`${t(locale, 'ai.fact.change', { year: prior.year })}: ${signed}`, {
        kind: 'history',
        id: `${questionId ?? r.id}:${prior.year}:change`,
        label: `${t(locale, 'ai.fact.change', { year: prior.year })}: ${signed}`,
        value: String(deltaPct),
        unit: '%',
        year: prior.year,
        ...base,
      })
    }
  }

  const anomalies: Anomaly[] = questionId
    ? detectAnomaliesForAssignment(
        {
          id: r.id,
          questionnaire_item_id: questionId,
          entity_id: str(r.entity_id),
          entity_name: entity ?? '',
          gri_code: code,
          line_item: str(r.line_item),
          line_item_zh: (r.line_item_zh as string | null) ?? null,
          unit,
          value: numeric,
          response_type: (r.response_type as string | null) ?? null,
          narrative_body: (r.narrative_body as string | null) ?? null,
          status: r.status,
          evidence_ids: Array.isArray(r.evidence_ids) ? (r.evidence_ids as string[]) : null,
          due_date: iso(r.due_date),
          last_updated: iso(r.last_updated),
        },
        history.map((h) => ({ questionnaire_item_id: questionId, year: h.year, value: h.value })),
        undefined,
        locale,
      )
    : []
  for (const a of anomalies) {
    add(`${t(locale, 'ai.fact.check')} (${a.severity}): ${a.headline} ${a.detail}`, {
      kind: 'anomaly',
      id: a.id,
      label: a.headline,
      href: '/data/anomalies',
      code,
      entity,
      assignmentId: r.id,
    })
  }

  add(`${t(locale, 'ai.fact.evidence')}: ${evidence.length}`, {
    kind: 'assignment',
    id: `${r.id}:evidence`,
    label: `${t(locale, 'ai.fact.evidence')}: ${evidence.length}`,
    ...base,
  })
  for (const f of evidence.slice(0, 8)) {
    add(
      `${t(locale, 'ai.fact.evidence_file')}: ${untrusted(f.filename, 200)} (${f.file_type ?? '?'}, ${iso(f.uploaded_at)?.slice(0, 10) ?? '?'}${f.uploaded_by_name ? `, ${f.uploaded_by_name}` : ''})`,
      { kind: 'evidence', id: f.id, label: f.filename.slice(0, 160), href },
    )
  }
  if (typeof r.comment === 'string' && r.comment.trim()) {
    add(`${t(locale, 'ai.fact.comment')}: ${untrusted(r.comment, 1500)}`, {
      kind: 'assignment',
      id: `${r.id}:comment`,
      label: t(locale, 'ai.fact.comment'),
      ...base,
    })
  }
  const submittedAt = iso(r.submitted_at)
  if (submittedAt) {
    add(`${t(locale, 'ai.fact.submission')}: ${submittedAt.slice(0, 10)}`, {
      kind: 'assignment',
      id: `${r.id}:submission`,
      label: `${t(locale, 'ai.fact.submission')}: ${submittedAt.slice(0, 10)}`,
      ...base,
    })
  }
  const approval = approvals.find((a) => a.current)
  if (approval) {
    const line = `${approval.approvedAt.slice(0, 10)}${approval.approvedByName ? ` · ${approval.approvedByName}` : ''}`
    add(`${t(locale, 'ai.fact.approval')}: ${line}`, {
      kind: 'value',
      id: approval.approvalId,
      label: `${subject} · ${t(locale, 'ai.fact.approval')}`,
      value: approval.valueText,
      unit: approval.unit,
      assignmentId: r.id,
      contentHash: approval.contentHash,
      ...base,
    })
  }

  return {
    assignmentId: r.id,
    rowVersion: r.row_version,
    facts,
    citations,
    computed: {
      status: r.status,
      value: valueText,
      unit,
      priorValue: prior ? (toDecimalString(prior.value) ?? String(prior.value)) : null,
      priorYear: prior?.year ?? null,
      deltaPct,
      evidenceCount: evidence.length,
      anomalies: anomalies.map((a) => ({ type: a.anomaly_type, severity: a.severity, headline: a.headline })),
    },
  }
}

const MARKER = /\[(c\d+)\]/g

/** The citations a text refers to, in order; markers that name no fact are removed from the text. */
export function resolveMarkers(text: string, citations: Map<string, AiCitation>): { text: string; used: AiCitation[] } {
  const used: AiCitation[] = []
  const cleaned = text.replace(MARKER, (marker, key: string) => {
    const c = citations.get(key)
    if (!c) return ''
    if (!used.includes(c)) used.push(c)
    return marker
  })
  return { text: cleaned.trim(), used }
}

function factsBlock(f: AssignmentFacts, locale: Locale): string {
  return `${locale === 'zh' ? '事实：' : 'FACTS:'}\n${f.facts.map((x) => x.line).join('\n')}`
}

export interface ExplainResult {
  result: LlmResult
  text: string
  citations: AiCitation[]
  numerals: AiNumeralCheck
}

export async function explainValue(provider: LlmProvider, f: AssignmentFacts, locale: Locale): Promise<ExplainResult> {
  const result = await provider.complete({
    system: explainValueSystemPrompt(locale),
    cacheSystem: true,
    maxTokens: 700,
    effort: 'low',
    messages: [{ role: 'user', content: factsBlock(f, locale) }],
  })
  if (!result.ok) return { result, text: '', citations: [], numerals: { verified: true, unverified: [] } }
  const resolved = resolveMarkers(result.text, f.citations)
  return {
    result,
    text: resolved.text,
    citations: resolved.used,
    numerals: checkNumerals(
      resolved.text,
      f.facts.map((x) => x.line),
    ),
  }
}

export const REVIEW_SUMMARY_SPEC: LlmJsonSpec = {
  name: 'review_summary',
  description: 'A briefing for the reviewer of one submitted disclosure.',
  schema: {
    type: 'object',
    properties: {
      summary: { type: 'string', description: 'One or two sentences.' },
      points: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            kind: { type: 'string', enum: ['change', 'anomaly', 'evidence', 'note'] },
            text: { type: 'string' },
          },
          required: ['kind', 'text'],
        },
      },
    },
    required: ['summary', 'points'],
  },
}

const POINT_KINDS = new Set(['change', 'anomaly', 'evidence', 'note'])
const MAX_POINTS = 6

export interface ReviewSummaryBody {
  summary: string
  points: Array<{ kind: 'change' | 'anomaly' | 'evidence' | 'note'; text: string }>
  citations: AiCitation[]
  numerals: AiNumeralCheck
}

export async function summariseForReview(
  provider: LlmProvider,
  f: AssignmentFacts,
  locale: Locale,
): Promise<{ result: LlmResult; body: ReviewSummaryBody | null }> {
  const result = await provider.complete({
    system: reviewSummarySystemPrompt(locale),
    cacheSystem: true,
    maxTokens: 900,
    effort: 'low',
    json: REVIEW_SUMMARY_SPEC,
    messages: [{ role: 'user', content: factsBlock(f, locale) }],
  })
  if (!result.ok) return { result, body: null }
  const raw = (result.json ?? {}) as { summary?: unknown; points?: unknown }
  const used: AiCitation[] = []
  const take = (text: string): string => {
    const r = resolveMarkers(text, f.citations)
    for (const c of r.used) if (!used.includes(c)) used.push(c)
    return r.text
  }
  const summary = take(typeof raw.summary === 'string' ? raw.summary : '')
  const points = (Array.isArray(raw.points) ? raw.points : [])
    .filter(
      (p): p is { kind: ReviewSummaryBody['points'][number]['kind']; text: string } =>
        Boolean(p) &&
        typeof p === 'object' &&
        POINT_KINDS.has(str((p as { kind?: unknown }).kind)) &&
        typeof (p as { text?: unknown }).text === 'string',
    )
    .slice(0, MAX_POINTS)
    .map((p) => ({ kind: p.kind, text: take(p.text) }))
    .filter((p) => p.text)
  const numerals = checkNumerals(
    [summary, ...points.map((p) => p.text)].join('\n'),
    f.facts.map((x) => x.line),
  )
  return { result, body: { summary, points, citations: used, numerals } }
}
