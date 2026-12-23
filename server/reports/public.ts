/**
 * Public, token-gated report views (no session):
 *
 *   GET /api/reports?view=verify&token=   recompute and check a published report's hashes
 *   GET /api/reports?view=public&token=   a published report behind a share link
 *                                         (optional password in the `x-share-password` header)
 *
 * These are the targets of the QR codes printed in frozen reports and of share
 * links already handed out: their URLs and success payloads
 * (shared/contracts/reports.ts VerifyResult / PublicReport) never change.
 *
 * A token does not name its organisation: the control-plane token index
 * (server/platform/publicTokens.ts) names it, and everything is read from that
 * organisation's region database only.
 */
import { definePublicAction, type PublicRegistry } from '../http/registry.js'
import type { PublicActionContext } from '../http/context.js'
import { AppError, httpError } from '../http/errors.js'
import type { Sql } from '../platform/db.js'
import { findByPublicToken } from '../platform/publicTokens.js'
import { readStoredBytes } from '../platform/storage.js'
import { contentHashOf, dateOnly, sha256Hex, type ReportContent } from './lifecycle.js'
import { versionLabel } from '../../shared/reports/lifecycle.js'
import { orgDisplayName } from '../../shared/org/displayName.js'
import { publicReportViewQueries as q, type PublicReport, type VerifyResult } from '../../shared/contracts/reports.js'

/** The context every entry here runs with (server/http/context.ts). */
export type PublicDispatchContext = PublicActionContext

/** Requests per IP per minute on each public view; share-link passwords get a tighter, fail-closed limit. */
const VIEW_LIMIT = { windowSeconds: 60, max: 60 } as const
const PASSWORD_LIMIT = { windowSeconds: 60, max: 20, failClosed: true } as const

interface ArtifactRow {
  id: string
  org_id: string
  report_id: string | null
  report_version_id: string | null
  pdf_content: Buffer | null
  pdf_storage_path: string | null
  pdf_sha256: string
  pdf_size: number
  content_sha256: string | null
  version: number
  framework_id: string
  published_at: string
  locale: string | null
  anchor_tip_hash: string | null
  anchored_at: string | null
  anchor_calendar_url: string | null
  org_name: string
  org_name_zh: string | null
  published_by_name: string | null
  period_year: number | null
  label: string | null
  org_country: string | null
  org_region: string | null
}

interface ShareLinkRow {
  id: string
  org_id: string
  artifact_id: string | null
  expires_at: string | null
  password_hash: string | null
  is_active: boolean
}

/** Which public footer applies (ICP / 公安备案 only for mainland organisations). */
const marketOf = (country: string | null, region: string | null): 'cn' | 'global' =>
  (country ?? '').toUpperCase() === 'CN' || region === 'cn' ? 'cn' : 'global'

async function artifactByToken(sql: Sql, verificationToken: string): Promise<ArtifactRow | undefined> {
  const rows = (await sql`
    SELECT ra.id, ra.org_id, ra.report_id, ra.report_version_id, ra.pdf_content, ra.pdf_storage_path, ra.pdf_sha256, ra.pdf_size, ra.content_sha256,
           ra.version, ra.framework_id, ra.published_at, COALESCE(ra.locale, ra.metadata->>'locale') AS locale,
           ra.anchor_tip_hash, ra.anchored_at, ra.anchor_calendar_url, o.name AS org_name, o.name_zh AS org_name_zh, u.name AS published_by_name,
           rp.year AS period_year, ra.metadata->>'label' AS label,
           o.country AS org_country, to_jsonb(o)->>'region' AS org_region
    FROM report_artifacts ra
    JOIN organisations o ON o.id = ra.org_id
    LEFT JOIN users u ON u.id = ra.published_by
    LEFT JOIN reporting_periods rp ON rp.id = ra.period_id
    WHERE ra.verification_token = ${verificationToken}
    LIMIT 1
  `) as ArtifactRow[]
  return rows.at(0)
}

/**
 * Recompute everything a reader can check, server side. The page also gets
 * the frozen content so the browser can recompute the content hash itself.
 */
async function verify(token: string): Promise<VerifyResult> {
  const found = await findByPublicToken('report_verify', token, (sql) => artifactByToken(sql, token))
  if (!found) throw httpError.notFound('not_found', { log: 'unknown verification token' })
  const { sql, row: ra } = found
  const pdf = await readStoredBytes('report-artifacts', { storagePath: ra.pdf_storage_path, bytes: ra.pdf_content })
  const checks: VerifyResult['checks'] = [{ key: 'pdf', ok: !!pdf && sha256Hex(pdf) === ra.pdf_sha256 }]
  let report: VerifyResult['report'] = null
  let content: ReportContent | null = null
  if (ra.report_version_id) {
    const vRows = (await sql`
      SELECT v.id, v.major, v.minor, v.rc, v.state, v.snapshot, v.content_hash, v.frozen_at, v.board_meeting_date,
             v.board_resolution_no, v.board_session, r.title
      FROM report_versions v JOIN reports r ON r.id = v.report_id
      WHERE v.id = ${ra.report_version_id} AND v.org_id = ${ra.org_id}
    `) as Array<{
      id: string
      major: number
      minor: number
      rc: number
      state: string
      snapshot: ReportContent
      content_hash: string
      frozen_at: string
      board_meeting_date: string | Date | null
      board_resolution_no: string | null
      board_session: string | null
      title: string
    }>
    const v = vRows.at(0)
    if (!v) {
      checks.push({ key: 'content', ok: false })
    } else {
      const recomputed = contentHashOf(v.snapshot)
      checks.push({ key: 'content', ok: recomputed === v.content_hash && v.content_hash === ra.content_sha256 })
      const sigs = (await sql`
        SELECT s.content_hash, s.signed_at, s.voided_at, u.name FROM report_signatures s LEFT JOIN users u ON u.id = s.signer_id
        WHERE s.version_id = ${v.id} ORDER BY s.signed_at
      `) as Array<{ content_hash: string; signed_at: string; voided_at: string | null; name: string | null }>
      const live = sigs.filter((s) => !s.voided_at)
      checks.push({ key: 'signatures', ok: live.length > 0 && live.every((s) => s.content_hash === v.content_hash) })
      checks.push({ key: 'board', ok: !!v.board_meeting_date && !!v.board_resolution_no })
      content = v.snapshot
      const meetingDate = dateOnly(v.board_meeting_date)
      report = {
        title: v.title,
        label: versionLabel(v.major, v.minor, null),
        candidateLabel: versionLabel(v.major, v.minor, v.rc),
        state: v.state,
        contentHash: v.content_hash,
        recomputedHash: recomputed,
        frozenAt: new Date(v.frozen_at).toISOString(),
        board: meetingDate ? { meetingDate, resolutionNo: v.board_resolution_no, session: v.board_session } : null,
        signatures: live.map((s) => ({
          name: s.name,
          signedAt: new Date(s.signed_at).toISOString(),
          contentHash: s.content_hash,
        })),
      }
    }
  }
  return {
    verified: checks.every((c) => c.ok),
    checks,
    organisation: orgDisplayName({ name: ra.org_name, name_zh: ra.org_name_zh }, ra.locale),
    market: marketOf(ra.org_country, ra.org_region),
    framework: ra.framework_id,
    year: ra.period_year,
    locale: ra.locale,
    published: { at: ra.published_at, by: ra.published_by_name, version: ra.version },
    pdf: { sha256: ra.pdf_sha256, size: ra.pdf_size },
    anchor: ra.anchor_tip_hash
      ? { tipHash: ra.anchor_tip_hash, calendar: ra.anchor_calendar_url, anchoredAt: ra.anchored_at }
      : null,
    report,
    content,
  }
}

async function sharedReport(ctx: PublicActionContext, token: string): Promise<PublicReport> {
  const found = await findByPublicToken('report_share', token, async (sql) => {
    const rows = (await sql`
      SELECT id, org_id, report_id AS artifact_id, expires_at, password_hash, is_active
      FROM report_share_links WHERE token = ${token} LIMIT 1
    `) as ShareLinkRow[]
    return rows.at(0)
  })
  if (!found) throw httpError.notFound('not_found', { log: 'unknown share link' })
  const { sql, row: link } = found
  if (!link.is_active) throw httpError.gone('revoked')
  if (link.expires_at && new Date(link.expires_at).getTime() < Date.now()) throw httpError.gone('expired')
  if (link.password_hash) {
    await ctx.rateLimit({ key: `share:${token.slice(0, 40)}:${ctx.ip}`, ...PASSWORD_LIMIT })
    const hdr = ctx.req.headers['x-share-password']
    const provided = (Array.isArray(hdr) ? hdr[0] : hdr) ?? ''
    // The client keys its password prompt off these two codes and `password_required`.
    if (!provided) throw new AppError(401, 'password_required', { details: { password_required: true } })
    // Also capped per link, so guesses spread over many addresses are bounded too.
    await ctx.rateLimit({ key: `share-pw:${token.slice(0, 40)}`, windowSeconds: 600, max: 60, failClosed: true })
    const ok = await (await import('bcryptjs')).default.compare(provided, link.password_hash)
    if (!ok) throw new AppError(401, 'password_invalid', { details: { password_required: true } })
  }
  if (!link.artifact_id) throw httpError.notFound()
  const rows = (await sql`
    SELECT ra.id, ra.verification_token, ra.pdf_sha256, ra.content_sha256, ra.published_at, ra.snapshot, ra.framework_id,
           COALESCE(ra.locale, ra.metadata->>'locale') AS locale, o.name AS org_name, o.name_zh AS org_name_zh, u.name AS published_by_name,
           o.country AS org_country, to_jsonb(o)->>'region' AS org_region
    FROM report_artifacts ra JOIN organisations o ON o.id = ra.org_id LEFT JOIN users u ON u.id = ra.published_by
    WHERE ra.id = ${link.artifact_id} AND ra.org_id = ${link.org_id} AND ra.is_draft = false
  `) as Array<{
    id: string
    verification_token: string
    pdf_sha256: string
    content_sha256: string | null
    published_at: string
    snapshot: Record<string, unknown> | null
    framework_id: string
    locale: string | null
    org_name: string
    org_name_zh: string | null
    published_by_name: string | null
    org_country: string | null
    org_region: string | null
  }>
  const ra = rows.at(0)
  if (!ra) throw httpError.notFound('not_found', { log: 'shared artifact no longer published' })
  await sql`UPDATE report_share_links SET view_count = view_count + 1 WHERE id = ${link.id}`
  const snap = (ra.snapshot ?? {}) as {
    sections?: unknown
    metrics?: unknown
    narratives?: unknown
    framework?: { reportTitle?: string }
    period?: { year?: number; label?: string }
    signoff?: unknown
  }
  return {
    ok: true,
    passwordProtected: !!link.password_hash,
    market: marketOf(ra.org_country, ra.org_region),
    report: {
      organisation: orgDisplayName({ name: ra.org_name, name_zh: ra.org_name_zh }, ra.locale),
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
  }
}

export const publicReportViews = {
  verify: definePublicAction({
    schema: q.verify,
    run: async (ctx, input) => {
      await ctx.rateLimit({ key: `reports:verify:${ctx.ip}`, ...VIEW_LIMIT })
      return verify(input.token)
    },
  }),
  public: definePublicAction({
    schema: q.public,
    run: async (ctx, input) => {
      await ctx.rateLimit({ key: `reports:public:${ctx.ip}`, ...VIEW_LIMIT })
      return sharedReport(ctx, input.token)
    },
  }),
} satisfies PublicRegistry
