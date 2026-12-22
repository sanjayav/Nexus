/**
 * Rendering and publishing frozen report versions. Kept apart from
 * _reportLifecycle.ts because it loads the PDF renderer (heavy).
 *
 *   candidatePdf  the 签批稿 signatories read: rendered on demand from the
 *                 frozen content, watermarked, never stored.
 *   publish       P1–P3, then ONE render of the locked version → PDF bytes +
 *                 SHA-256 stored in report_artifacts with the renderer input
 *                 (DOCX and the public link re-render from it), the content
 *                 hash it came from, an OpenTimestamps anchor and a chain record.
 *                 The PDF bytes go to the private `report-artifacts` bucket when
 *                 Supabase Storage is configured (pdf_storage_path), else into
 *                 the row (pdf_content) — server/platform/storage.ts.
 */
import * as crypto from 'crypto'
import type { Sql } from '../platform/db.js'
import { firstRow } from '../platform/pgSql.js'
import { appBaseUrl } from '../platform/appUrl.js'
import { appendChainRecord } from '../ledger/hashChain.js'
import { anchorPdfToOts, renderReportPdf } from './generator.js'
import { reportInputFromContent, toHantEdition, type VersionMeta } from './render.js'
import {
  ReportError,
  canManage,
  canPublish,
  civilDate,
  labelOf,
  loadBundle,
  openVersion,
  orgTimeZone,
  versionFacts,
  type Actor,
  type Bundle,
  type VersionRow,
} from './lifecycle.js'
import { versionLabel } from '../../shared/reports/lifecycle.js'
import { discardObject, getStorage, reportPdfObjectPath } from '../platform/storage.js'
import { indexPublicToken } from '../platform/publicTokens.js'

function metaOf(b: Bundle, v: VersionRow, final: boolean): VersionMeta {
  return {
    versionLabel: labelOf(v),
    candidateLabel: versionLabel(v.major, v.minor, v.rc),
    contentHash: v.content_hash,
    frozenAt: v.frozen_at,
    frozenByName: v.frozen_by_name ?? '',
    final,
    signatures: b.signatures
      .filter((s) => s.version_id === v.id && !s.voided_at)
      .map((s) => ({ name: s.signer_name ?? '', signedAt: s.signed_at })),
    board:
      v.board_meeting_date && v.board_resolution_no
        ? { meetingDate: v.board_meeting_date, resolutionNo: v.board_resolution_no, session: v.board_session }
        : null,
  }
}

/** PDF of a frozen version (candidate or locked) for reading before release. Not stored, not a filing artefact. */
export async function candidatePdf(
  sql: Sql,
  orgId: string,
  b: Bundle,
  v: VersionRow,
): Promise<{ bytes: Buffer; filename: string }> {
  // Public links in an artefact come only from APP_BASE_URL (server/platform/appUrl.ts).
  const baseUrl = appBaseUrl()
  const input = await reportInputFromContent(sql, {
    orgId,
    content: v.snapshot,
    meta: metaOf(b, v, false),
    verification: { token: `${labelOf(v)}-${v.content_hash.slice(0, 12)}`, baseUrl },
    publishedBy: v.frozen_by_name ?? '',
    publishedAt: v.frozen_at,
  })
  const { bytes } = await renderReportPdf(input)
  return { bytes, filename: `${b.report.title}-${labelOf(v)}.pdf` }
}

export async function publish(sql: Sql, orgId: string, a: Actor, reportId: string, publisherName: string) {
  const baseUrl = appBaseUrl()
  if (!a.permissions.has('reports.publish')) throw new ReportError(403, 'forbidden')
  const b = await loadBundle(sql, orgId, reportId)
  if (!canManage(b.report, a)) throw new ReportError(403, 'forbidden')
  const v = openVersion(b)
  if (!v) throw new ReportError(409, 'gate_failed', 'Only a locked version can be published', [{ gate: 'P1' }])
  const today = civilDate(new Date(), orgTimeZone(b.report.org_country))
  const g = canPublish(versionFacts(b, v), a.id, today, b.report.annual_report_date)
  if (!g.ok)
    throw new ReportError(409, 'gate_failed', `Refused: ${g.failures.map((f) => f.gate).join(', ')}`, g.failures)

  const publishedAt = new Date().toISOString()
  const token = crypto.randomBytes(18).toString('base64url')
  const input = await reportInputFromContent(sql, {
    orgId,
    content: v.snapshot,
    meta: metaOf(b, v, true),
    verification: { token, baseUrl },
    publishedBy: publisherName,
    publishedAt,
  })
  const { bytes, sha256, byteLength } = await renderReportPdf(input)
  const inputJson = JSON.stringify(input)
  const inputSha = crypto.createHash('sha256').update(inputJson).digest('hex')
  const anchor = await anchorPdfToOts(sha256)
  const vRows = (await sql`
    SELECT COALESCE(MAX(version), 0)::int AS n FROM report_artifacts
    WHERE org_id = ${orgId} AND period_id = ${b.report.period_id} AND framework_id = ${b.report.framework_id}
  `) as Array<{ n: number }>
  const nextVersion = firstRow(vRows, 'MAX(version) of report_artifacts').n + 1
  const artifactId = crypto.randomUUID()
  const label = labelOf(v)

  // A+H issuers file on HKEX in 繁體中文（香港）: the HKEX report publishes a second,
  // separately hashed edition rendered from the same frozen version.
  let hant: {
    id: string
    token: string
    bytes: Buffer
    sha256: string
    byteLength: number
    json: string
    inputSha: string
  } | null = null
  if (b.report.framework_id === 'hkex-esg' && b.report.language === 'zh') {
    const hantToken = crypto.randomBytes(18).toString('base64url')
    const hantInput = await toHantEdition(
      await reportInputFromContent(sql, {
        orgId,
        content: v.snapshot,
        meta: metaOf(b, v, true),
        verification: { token: hantToken, baseUrl },
        publishedBy: publisherName,
        publishedAt,
      }),
    )
    const r = await renderReportPdf(hantInput)
    const json = JSON.stringify(hantInput)
    hant = {
      id: crypto.randomUUID(),
      token: hantToken,
      ...r,
      json,
      inputSha: crypto.createHash('sha256').update(json).digest('hex'),
    }
  }
  // Object storage first: the row (and the published state) only commit once the bytes are safely stored.
  const store = getStorage()
  const pdfPath = store ? reportPdfObjectPath(orgId, artifactId) : null
  const hantPath = store && hant ? reportPdfObjectPath(orgId, hant.id) : null
  const stored: string[] = []
  const discardStored = async (why: string) => {
    if (store) for (const p of stored) await discardObject(store, 'report-artifacts', p, why)
  }
  if (store && pdfPath) {
    try {
      await store.upload('report-artifacts', pdfPath, bytes, 'application/pdf')
      stored.push(pdfPath)
      if (hant && hantPath) {
        await store.upload('report-artifacts', hantPath, hant.bytes, 'application/pdf')
        stored.push(hantPath)
      }
    } catch (e) {
      await discardStored('publish failed while storing the PDF')
      throw e
    }
  }
  try {
    // Public QR-code lookups route through the control-plane token index (server/platform/publicTokens.ts).
    await indexPublicToken('report_verify', token, orgId)
    if (hant) await indexPublicToken('report_verify', hant.token, orgId)
    await sql.transaction([
      sql`SELECT nexus_guard(EXISTS(SELECT 1 FROM report_versions WHERE id = ${v.id} AND state = 'locked' AND content_hash = ${v.content_hash}), 'conflict')`,
      sql`SELECT nexus_guard(EXISTS(SELECT 1 FROM reports WHERE id = ${b.report.id} AND state = 'locked'), 'conflict')`,
      sql`
        INSERT INTO report_artifacts (
          id, org_id, period_id, framework_id, version, pdf_content, pdf_storage_path, pdf_sha256, pdf_size, page_count, is_draft,
          anchor_receipt, anchor_tip_hash, anchor_calendar_url, anchored_at, verification_token, published_by, published_at,
          metadata, snapshot, snapshot_sha256, locale, report_id, report_version_id, content_sha256
        ) VALUES (
          ${artifactId}, ${orgId}, ${b.report.period_id}, ${b.report.framework_id}, ${nextVersion}, ${pdfPath ? null : bytes}, ${pdfPath}, ${sha256}, ${byteLength}, ${null}, false,
          ${anchor?.receipt ?? null}, ${anchor ? sha256 : null}, ${anchor?.calendarUrl ?? null}, ${anchor?.anchoredAt ?? null}, ${token}, ${a.id}, ${publishedAt},
          ${JSON.stringify({ label, sections: input.sections?.length ?? 0, citations: input.metrics.length, locale: input.locale })}::jsonb,
          ${inputJson}::jsonb, ${inputSha}, ${input.locale ?? 'en'}, ${b.report.id}, ${v.id}, ${v.content_hash}
        )
      `,
      ...(hant
        ? [
            sql`
        INSERT INTO report_artifacts (
          id, org_id, period_id, framework_id, version, pdf_content, pdf_storage_path, pdf_sha256, pdf_size, is_draft, verification_token,
          published_by, published_at, metadata, snapshot, snapshot_sha256, locale, report_id, report_version_id, content_sha256
        ) VALUES (
          ${hant.id}, ${orgId}, ${b.report.period_id}, ${b.report.framework_id}, ${nextVersion}, ${hantPath ? null : hant.bytes}, ${hantPath}, ${hant.sha256}, ${hant.byteLength}, false, ${hant.token},
          ${a.id}, ${publishedAt}, ${JSON.stringify({ label, edition: 'zh-Hant', locale: 'zh-Hant' })}::jsonb, ${hant.json}::jsonb, ${hant.inputSha},
          'zh-Hant', ${b.report.id}, ${v.id}, ${v.content_hash}
        )
      `,
          ]
        : []),
      sql`UPDATE report_versions SET state = 'published', published_by = ${a.id}, published_at = ${publishedAt} WHERE id = ${v.id}`,
      sql`UPDATE reports SET state = 'published', revision = revision + 1, updated_at = now() WHERE id = ${b.report.id}`,
      sql`
        INSERT INTO audit_log (org_id, user_id, action, resource_type, resource_id, details, ip_address)
        VALUES (${orgId}, ${a.id}, 'report.published', 'report', ${b.report.id},
                ${JSON.stringify({ version_id: v.id, label, artifact_id: artifactId, pdf_sha256: sha256, content_hash: v.content_hash })}::jsonb, ${a.ip})
      `,
    ])
  } catch (e) {
    await discardStored('publish transaction rolled back')
    if (/nexus_guard:/.test(e instanceof Error ? e.message : ''))
      throw new ReportError(409, 'conflict', 'The report changed while publishing. Reload and try again.')
    throw e
  }
  await appendChainRecord(sql, orgId, {
    record_type: 'report_published',
    reference_id: artifactId,
    event_type: 'Report Generated',
    facility_name: b.report.title,
    metadata: {
      report_id: b.report.id,
      version_id: v.id,
      label,
      pdf_sha256: sha256,
      content_hash: v.content_hash,
      verification_token: token,
      anchored: !!anchor,
    },
  })
  return {
    artifactId,
    label,
    verificationToken: token,
    verifyUrl: `${baseUrl}/verify/${token}`,
    pdfSha256: sha256,
    pdfSize: byteLength,
    contentHash: v.content_hash,
    anchored: !!anchor,
    hantEdition: hant ? { artifactId: hant.id, verificationToken: hant.token, pdfSha256: hant.sha256 } : null,
  }
}
