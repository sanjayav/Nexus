/**
 * DOCX (Word) report renderer. Mirrors the data assembly done by
 * `_reportGenerator.ts` for the PDF path, but emits a .docx via the
 * `docx` package — title page, executive summary, framework sections,
 * data tables, footer with audit hash.
 *
 * Don't aim for pixel-perfect; aim for "auditor can read and edit it."
 *
 * Language follows `input.locale` (server/reports/i18n.ts). Runs and heading
 * styles carry an East Asian font and the zh-CN language tag so Chinese text
 * renders in a consistent font and proofs as Chinese in Word.
 */
import {
  Document,
  Packer,
  Paragraph,
  HeadingLevel,
  TextRun,
  AlignmentType,
  Table,
  TableRow,
  TableCell,
  WidthType,
  BorderStyle,
  Footer,
  PageBreak,
} from 'docx'
import type { ReportInput } from './pdf.js'
import { displayCode, formatReportDate, makeReportT, type ReportLocale, type ReportT } from './i18n.js'
import type { Sql } from '../platform/db.js'
import { AppError } from '../http/errors.js'
import { prepareHantHK, toHantHKSync } from '../../shared/zhHant.js'
import * as crypto from 'crypto'

/** Latin fonts plus an East Asian font so Chinese never falls back to a random theme font. */
const DOCX_FONT = {
  ascii: 'Calibri',
  hAnsi: 'Calibri',
  cs: 'Calibri',
  // Windows ships Microsoft YaHei; Word for Mac substitutes PingFang SC / SimSun.
  eastAsia: 'Microsoft YaHei',
} as const

function docxLanguage(locale: ReportLocale) {
  // `value` drives proofing for Latin runs, `eastAsia` for CJK runs.
  return locale === 'zh' ? { value: 'zh-CN', eastAsia: 'zh-CN' } : { value: 'en-US', eastAsia: 'zh-CN' }
}

function p(text: string, opts: { bold?: boolean; size?: number; italics?: boolean } = {}): Paragraph {
  return new Paragraph({
    children: [new TextRun({ text, bold: opts.bold, size: opts.size, italics: opts.italics })],
  })
}

function heading(text: string, level: (typeof HeadingLevel)[keyof typeof HeadingLevel]): Paragraph {
  return new Paragraph({ text, heading: level })
}

function thinBorder() {
  return {
    top: { style: BorderStyle.SINGLE, size: 4, color: '999999' },
    bottom: { style: BorderStyle.SINGLE, size: 4, color: '999999' },
    left: { style: BorderStyle.SINGLE, size: 4, color: '999999' },
    right: { style: BorderStyle.SINGLE, size: 4, color: '999999' },
    insideHorizontal: { style: BorderStyle.SINGLE, size: 2, color: 'CCCCCC' },
    insideVertical: { style: BorderStyle.SINGLE, size: 2, color: 'CCCCCC' },
  }
}

function headerCell(text: string): TableCell {
  return new TableCell({
    children: [new Paragraph({ children: [new TextRun({ text, bold: true })] })],
    shading: { fill: 'E5E7EB' },
  })
}

function cell(text: string): TableCell {
  return new TableCell({ children: [new Paragraph(text)] })
}

function metricsTable(input: ReportInput, t: ReportT, codeColumn: string): Table {
  const locale = input.locale ?? 'en'
  const rows: TableRow[] = [
    new TableRow({
      tableHeader: true,
      children: [
        headerCell(codeColumn),
        headerCell(t('index.col.disclosure')),
        headerCell(t('metrics.col.section')),
        headerCell(t('metrics.col.value')),
        headerCell(t('metrics.col.unit')),
        headerCell(t('metrics.col.entities')),
      ],
    }),
  ]
  for (const m of input.metrics) {
    rows.push(
      new TableRow({
        children: [
          cell(displayCode(m.gri_code, input.framework)),
          cell(m.line_item),
          cell(m.subsection ? `${m.section} · ${m.subsection}` : m.section),
          cell(
            typeof m.value === 'number' ? m.value.toLocaleString(locale === 'zh' ? 'zh-CN' : 'en-US') : String(m.value),
          ),
          cell(m.unit ?? ''),
          cell(String(m.entity_count)),
        ],
      }),
    )
  }
  return new Table({
    rows,
    width: { size: 100, type: WidthType.PERCENTAGE },
    // Explicit grid (twips, ~A4 text width) so viewers that ignore the
    // percentage width don't collapse the columns.
    columnWidths: [1500, 3000, 1800, 1100, 900, 700],
    borders: thinBorder(),
  })
}

function contentIndexTable(input: ReportInput, t: ReportT, codeColumn: string): Table {
  const statusLabel = (s: 'fully' | 'partially' | 'omitted') =>
    s === 'fully'
      ? t('index.status.fully')
      : s === 'partially'
        ? t('index.status.partially')
        : t('index.status.omitted')
  const rows: TableRow[] = [
    new TableRow({
      tableHeader: true,
      children: [
        headerCell(codeColumn),
        headerCell(t('index.col.disclosure')),
        headerCell(t('index.col.section')),
        headerCell(t('index.col.status')),
        headerCell(t('index.col.approvedTotal')),
      ],
    }),
  ]
  for (const r of input.contentIndex) {
    rows.push(
      new TableRow({
        children: [
          cell(displayCode(r.gri_code, input.framework)),
          cell(r.line_item),
          cell(r.subsection || r.section),
          cell(statusLabel(r.status)),
          cell(`${r.approved} / ${r.total}`),
        ],
      }),
    )
  }
  return new Table({
    rows,
    width: { size: 100, type: WidthType.PERCENTAGE },
    columnWidths: [1500, 3700, 2000, 900, 900],
    borders: thinBorder(),
  })
}

function sectionParagraphs(sections: NonNullable<ReportInput['sections']>): Paragraph[] {
  const out: Paragraph[] = []
  let chapter = ''
  for (const sec of sections) {
    if (sec.chapter !== chapter) {
      chapter = sec.chapter
      out.push(heading(sec.chapter, HeadingLevel.HEADING_1))
    }
    out.push(heading(`${sec.number} ${sec.title}`, HeadingLevel.HEADING_2))
    for (const para of sec.paragraphs) out.push(para.type === 'h' ? p(para.text, { bold: true }) : p(para.text))
  }
  return out
}

/** Build the docx Document from a pre-assembled ReportInput. */
export function buildDocx(input: ReportInput, sha256: string): Document {
  const {
    org,
    framework,
    period,
    metrics,
    narratives,
    contentIndex,
    assurance,
    verification,
    publishedBy,
    publishedAt,
  } = input
  const locale: ReportLocale = input.locale ?? 'en'
  const baseT = makeReportT(locale)
  const t: ReportT = input.script === 'hant' ? (k, v) => toHantHKSync(baseT(k, v)) : baseT
  const date = (v: string) => formatReportDate(v, locale)
  const indexTitle = framework.indexTitle || `${framework.code} Content Index`
  const codeColumn = framework.codeColumn || t('metrics.col.code')
  const reportTitle = framework.reportTitle || t('cover.reportTitle')
  const verifyUrl = `${verification.baseUrl}/verify/${verification.token}`
  const language = docxLanguage(locale)

  // ── Section: title page ──
  const titleSection = {
    properties: {},
    footers: {
      default: new Footer({
        children: [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [
              new TextRun({ text: `${org.name} · ${framework.name} · ${period.label}`, size: 16, color: '666666' }),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [new TextRun({ text: `SHA-256: ${sha256}`, size: 14, color: '999999' })],
          }),
        ],
      }),
    },
    children: [
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [new TextRun({ text: org.name, bold: true, size: 56 })],
      }),
      org.legal_name && org.legal_name !== org.name ? p(org.legal_name, { italics: locale !== 'zh', size: 22 }) : p(''),
      new Paragraph({}),
      heading(reportTitle, HeadingLevel.TITLE),
      p(`${framework.name}`, { size: 28 }),
      p(t('docx.reportingPeriod', { label: period.label, year: period.year }), { size: 24 }),
      new Paragraph({}),
      new Paragraph({}),
      p(t('docx.publishedBy', { name: publishedBy }), { size: 22 }),
      p(t('docx.publishedAt', { date: date(publishedAt) }), { size: 22 }),
      p(t('docx.verificationUrl', { url: verifyUrl }), { size: 20 }),
      new Paragraph({ children: [new PageBreak()] }),

      // ── Executive summary (live-data reports only; a lifecycle report opens with its own chapters) ──
      ...(input.sections
        ? []
        : [
            heading(t('docx.execSummary'), HeadingLevel.HEADING_1),
            p(t('docx.summaryScope', { org: org.name, label: period.label, frameworkName: framework.name })),
            p(
              t('docx.summaryCounts', {
                metrics: metrics.length,
                narratives: narratives.length,
                sections: new Set(metrics.map((m) => m.section)).size,
              }),
            ),
            new Paragraph({ children: [new PageBreak()] }),
          ]),

      // ── Authored chapters (lifecycle report) or approved narrative disclosures ──
      ...(input.sections
        ? sectionParagraphs(input.sections)
        : [
            heading(t('docx.narrativeTitle'), HeadingLevel.HEADING_1),
            ...(narratives.length === 0
              ? [p(t('docx.noNarratives'), { italics: true })]
              : narratives.flatMap((n) => [
                  heading(`${displayCode(n.gri_code, framework)} — ${n.line_item}`, HeadingLevel.HEADING_2),
                  p(t('docx.sectionLine', { section: n.subsection ? `${n.section} · ${n.subsection}` : n.section }), {
                    italics: locale !== 'zh',
                    size: 18,
                  }),
                  ...n.body.split(/\n+/).map((line) => p(line)),
                ])),
          ]),
      new Paragraph({ children: [new PageBreak()] }),

      // ── Metrics table ──
      heading(t('docx.quantTitle'), HeadingLevel.HEADING_1),
      metrics.length === 0 ? p(t('docx.noMetrics'), { italics: true }) : metricsTable(input, t, codeColumn),
      new Paragraph({ children: [new PageBreak()] }),

      // ── Content index (framework-specific title) ──
      heading(indexTitle, HeadingLevel.HEADING_1),
      contentIndex.length === 0 ? p(t('index.empty'), { italics: true }) : contentIndexTable(input, t, codeColumn),
      new Paragraph({ children: [new PageBreak()] }),

      // ── Assurance ──
      heading(t('assurance.title'), HeadingLevel.HEADING_1),
      ...(assurance
        ? [
            p(t('docx.auditor', { firm: assurance.firm })),
            p(t('docx.signedBy', { name: assurance.signed_by })),
            p(t('docx.signedAt', { date: date(assurance.signed_at) })),
            p(
              t('docx.opinion', {
                opinion: assurance.opinion === 'reasonable' ? t('assurance.reasonable') : t('assurance.limited'),
              }),
            ),
            p(t('docx.reference', { reference: assurance.isae_reference })),
            assurance.notes ? p(assurance.notes) : p(''),
          ]
        : [p(t('assurance.none'), { italics: true })]),

      ...(input.signoff
        ? [
            heading(t('colophon.title'), HeadingLevel.HEADING_1),
            p(t('colophon.version', { label: input.signoff.versionLabel, candidate: input.signoff.candidateLabel })),
            p(t('colophon.hash', { hash: input.signoff.contentHash }), { size: 18 }),
            p(t('colophon.frozen', { date: date(input.signoff.frozenAt), name: input.signoff.frozenBy })),
            p(t('colophon.signatures')),
            ...input.signoff.signatures.map((sig) =>
              p(t('colophon.signature', { name: sig.name, date: date(sig.signedAt) })),
            ),
            p(
              input.signoff.board
                ? t('colophon.board', {
                    no: input.signoff.board.resolutionNo,
                    date: date(input.signoff.board.meetingDate),
                    session: input.signoff.board.session
                      ? t('colophon.boardSession', { session: input.signoff.board.session })
                      : '',
                  })
                : t('colophon.boardMissing'),
            ),
          ]
        : []),

      heading(t('docx.auditTrail'), HeadingLevel.HEADING_1),
      p(t('docx.sha', { sha: sha256 }), { size: 18 }),
      p(t('docx.token', { token: verification.token }), { size: 18 }),
      p(t('docx.verifyAt', { url: verifyUrl }), { size: 18 }),
    ],
  }

  // East Asian font + language on the document defaults and on the heading
  // styles (Word's built-in headings otherwise use theme fonts).
  const headingRun = { font: DOCX_FONT, language }
  return new Document({
    creator: 'Nexus Sustainability Reporting',
    title: `${org.name} ${framework.code} ${period.label}`,
    description: t('docx.description'),
    styles: {
      default: {
        document: { run: { font: DOCX_FONT, language } },
        title: { run: { ...headingRun, size: 52, bold: true } },
        heading1: { run: { ...headingRun, size: 32, bold: true, color: '1B6B7B' } },
        heading2: { run: { ...headingRun, size: 24, bold: true } },
      },
    },
    sections: [titleSection],
  })
}

/** ASCII-only token for the Content-Disposition `filename=` fallback. */
function asciiSlug(s: string): string {
  return s
    .normalize('NFKD')
    .replace(/[^A-Za-z0-9._-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
}

/**
 * Download filenames. `filename` is ASCII-only (safe in a raw header — a CJK
 * period label like `2025年度` used to make res.setHeader throw → 500);
 * `filenameUtf8` keeps the readable name for `filename*=UTF-8''…`.
 */
export function docxFilenames(input: Pick<ReportInput, 'framework' | 'period' | 'locale'>): {
  filename: string
  filenameUtf8: string
} {
  const code = input.framework.code.replace(/\s+/g, '_')
  const label = input.period.label.replace(/\s+/g, '_')
  const asciiLabel = asciiSlug(label) || String(input.period.year)
  const suffix = input.locale && input.locale !== 'en' ? `-${input.locale}` : ''
  return {
    filename: `report-${asciiSlug(code) || 'report'}-${asciiLabel}${suffix}.docx`,
    filenameUtf8: `report-${code}-${label}${suffix}.docx`,
  }
}

/**
 * Load the frozen report snapshot from the organisation's region database,
 * render the DOCX, return bytes. 404 not_found for an unknown artifact;
 * 409 snapshot_missing when the artifact predates publish snapshots
 * (0005_report_snapshot) and must be re-published to export DOCX.
 */
export async function generateDocx(
  sql: Sql,
  args: {
    orgId: string
    reportArtifactId: string
  },
): Promise<{ bytes: Buffer; sha256: string; filename: string; filenameUtf8: string; locale: ReportLocale }> {
  // Pull artifact context (period, framework, verification token, language).
  // `locale` is read via to_jsonb so this works before the column migration;
  // metadata.locale is written by the publish path as a fallback.
  const rows = (await sql`
    SELECT ra.id, ra.org_id, ra.period_id, ra.framework_id, ra.verification_token,
           ra.published_at, ra.assurance_request_id, u.name AS published_by_name,
           COALESCE(to_jsonb(ra)->>'locale', ra.metadata->>'locale') AS locale,
           ra.snapshot
    FROM report_artifacts ra
    LEFT JOIN users u ON u.id = ra.published_by
    WHERE ra.id = ${args.reportArtifactId} AND ra.org_id = ${args.orgId}
  `) as Array<{
    id: string
    org_id: string
    period_id: string
    framework_id: string
    verification_token: string
    published_at: string
    assurance_request_id: string | null
    published_by_name: string | null
    locale: string | null
    snapshot: ReportInput | null
  }>
  const ra = rows[0]
  if (!ra) throw new AppError(404, 'not_found', { log: `report artifact ${args.reportArtifactId} not found` })

  // The DOCX is a rendition of the PUBLISHED report: built from the snapshot
  // frozen at publish time, never from live (possibly edited) assignments.
  if (!ra.snapshot)
    throw new AppError(409, 'snapshot_missing', { log: `report artifact ${ra.id} has no publish snapshot` })
  const input: ReportInput = ra.snapshot

  // Hash a stable JSON form of the report payload so the DOCX carries an
  // audit fingerprint. (Separate from the PDF sha; same input but different
  // artefact bytes.)
  const payload = JSON.stringify({
    org: input.org.name,
    framework: input.framework.code,
    period: input.period.label,
    metrics: input.metrics,
    narratives: input.narratives,
    publishedAt: input.publishedAt,
  })
  // A lifecycle report carries the content hash its signatories signed.
  const sha256 = input.signoff?.contentHash ?? crypto.createHash('sha256').update(payload).digest('hex')

  if (input.script === 'hant') await prepareHantHK()
  const doc = buildDocx(input, sha256)
  const bytes = await Packer.toBuffer(doc)
  const { filename, filenameUtf8 } = docxFilenames(input)
  return {
    bytes: Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes),
    sha256,
    filename,
    filenameUtf8,
    locale: input.locale ?? 'en',
  }
}
