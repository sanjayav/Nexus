/**
 * Frozen report version → renderer input.
 *
 * Every output of a lifecycle report — the candidate PDF signatories read, the
 * published PDF, the DOCX, the public link and the iXBRL facts — is derived
 * from the version's stored content (`report_versions.snapshot`), never from
 * live assignments. Figures come from the citations pinned at freeze time and
 * are formatted by shared/reports/format.ts, exactly as the editor showed them.
 */
import QRCode from 'qrcode'
import type { Sql } from '../platform/db.js'
import type { ReportInput } from './pdf.js'
import { getReportFramework, type ReportLocale } from './i18n.js'
import type { ContentCitation, ReportContent } from './lifecycle.js'
import { formatCitedValue, formatDecimal, pendingPlaceholder, unitLabel } from '../../shared/reports/format.js'
import type { ReportLanguage } from '../../shared/reports/outlines.js'
import type { SectionBody } from '../../shared/reports/lifecycle.js'
import { toHantHKDeep } from '../../shared/zhHant.js'

/** Resolve a section body to plain paragraphs, figures printed from their pinned values. */
export function paragraphsOf(
  body: SectionBody,
  citations: ReadonlyMap<string, ContentCitation>,
  language: ReportLanguage,
) {
  return body.blocks
    .map((b) => ({
      type: b.type,
      text: b.runs
        .map((r) => {
          if (r.t === 'text') return r.text
          const c = citations.get(r.id)
          if (!c) return ''
          return c.value != null ? formatCitedValue(c.value, c.unit, language) : pendingPlaceholder(c.label, language)
        })
        .join(''),
    }))
    .filter((p) => p.text.trim().length > 0)
}

export interface VersionMeta {
  versionLabel: string
  candidateLabel: string
  contentHash: string
  frozenAt: string
  frozenByName: string
  final: boolean
  signatures: Array<{ name: string; signedAt: string }>
  board: { meetingDate: string; resolutionNo: string; session: string | null } | null
}

export async function reportInputFromContent(
  sql: Sql,
  args: {
    orgId: string
    content: ReportContent
    meta: VersionMeta
    verification: { token: string; baseUrl: string }
    publishedBy: string
    publishedAt: string
  },
): Promise<ReportInput> {
  const { content, meta } = args
  const language = content.report.language
  const locale: ReportLocale = language === 'zh' ? 'zh' : 'en'

  // Presentation only (brand colours, logo mark, HQ); the content itself is frozen.
  const brandRows = (await sql`
    SELECT primary_color, secondary_color, logo_mark, industry, headquarters, website
    FROM organisations WHERE id = ${args.orgId}
  `) as Array<{
    primary_color: string | null
    secondary_color: string | null
    logo_mark: string | null
    industry: string | null
    headquarters: string | null
    website: string | null
  }>
  const brand = brandRows[0] ?? {
    primary_color: null,
    secondary_color: null,
    logo_mark: null,
    industry: null,
    headquarters: null,
    website: null,
  }

  // A signed assurance statement for this period, if one exists.
  const ar = (await sql`
    SELECT auditor_firm, signed_by, signed_at, opinion_type, isae_reference, notes
    FROM assurance_requests
    WHERE org_id = ${args.orgId} AND period_id = ${content.period.id} AND status = 'signed'
    ORDER BY signed_at DESC LIMIT 1
  `) as Array<{
    auditor_firm: string | null
    signed_by: string | null
    signed_at: string | null
    opinion_type: string | null
    isae_reference: string | null
    notes: string | null
  }>

  const fw = getReportFramework(content.report.frameworkId, locale)
  const citations = new Map(content.citations.map((c) => [c.id, c]))
  const sectionTitle = new Map(content.sections.map((s) => [s.id, `${s.number} ${s.title}`]))
  const verifyUrl = `${args.verification.baseUrl}/verify/${args.verification.token}`
  const qrPngDataUrl = await QRCode.toDataURL(verifyUrl, {
    errorCorrectionLevel: 'M',
    margin: 0,
    width: 220,
    color: { dark: '#134E5A', light: '#FFFFFF' },
  })
  const year = content.period.year

  return {
    locale,
    org: {
      name: content.organisation.name,
      legal_name: content.organisation.legalName ?? undefined,
      country: content.organisation.country ?? undefined,
      primary_color: brand.primary_color ?? undefined,
      secondary_color: brand.secondary_color ?? undefined,
      logo_mark: brand.logo_mark ?? undefined,
      industry: brand.industry ?? undefined,
      headquarters: brand.headquarters ?? undefined,
      website: brand.website ?? undefined,
    },
    framework: { ...fw, reportTitle: content.report.title },
    period: {
      label: language === 'zh' ? `${year} 年度` : `FY${year}`,
      year,
      start_date: content.period.startDate,
      end_date: content.period.endDate,
    },
    metrics: content.citations
      .filter((c) => c.value != null)
      .map((c) => ({
        gri_code: c.code ?? '',
        line_item: c.label,
        section: sectionTitle.get(c.sectionId) ?? '',
        subsection: '',
        unit: unitLabel(c.unit, language) || null,
        value: Number(c.value),
        entity_count: 1,
        display: formatDecimal(c.value!, language),
      })),
    narratives: [],
    sections: content.sections.map((s) => ({
      number: s.number,
      chapter: s.chapter,
      title: s.title,
      paragraphs: paragraphsOf(s.body, citations, language),
    })),
    contentIndex: content.contentIndex.map((r) => ({
      gri_code: r.code,
      line_item: r.lineItem,
      section: '',
      status: r.status,
      approved: r.approved,
      total: r.total,
    })),
    assurance: ar[0]?.signed_at
      ? {
          firm: ar[0].auditor_firm ?? '',
          signed_by: ar[0].signed_by ?? '',
          signed_at: new Date(ar[0].signed_at).toISOString(),
          opinion: ar[0].opinion_type === 'reasonable' ? 'reasonable' : 'limited',
          isae_reference: ar[0].isae_reference ?? '',
          notes: ar[0].notes ?? undefined,
        }
      : null,
    verification: { token: args.verification.token, baseUrl: args.verification.baseUrl, qrPngDataUrl },
    publishedBy: args.publishedBy,
    publishedAt: args.publishedAt,
    signoff: {
      versionLabel: meta.versionLabel,
      candidateLabel: meta.candidateLabel,
      contentHash: meta.contentHash,
      frozenAt: meta.frozenAt,
      frozenBy: meta.frozenByName,
      signatures: meta.signatures,
      board: meta.board,
      final: meta.final,
    },
  }
}

/**
 * 繁體中文（香港） edition of a zh renderer input (HKEX filings): every human
 * string converted with shared/zhHant.ts; ids, figures and hashes untouched.
 */
export async function toHantEdition(input: ReportInput): Promise<ReportInput> {
  const converted = await toHantHKDeep(input)
  return { ...converted, verification: input.verification, script: 'hant' }
}

/** iXBRL rows for a frozen version: one per cited, approved figure. */
export function ixbrlRowsFromContent(content: ReportContent) {
  return content.citations
    .filter((c) => c.value != null)
    .map((c) => ({
      id: c.id,
      questionnaire_item_id: c.assignmentId ?? c.id,
      framework_id: c.frameworkId ?? content.report.frameworkId,
      gri_code: c.code,
      line_item: c.lineItem ?? c.label,
      value: Number(c.value),
      unit: c.unit,
      status: 'approved',
    }))
}
