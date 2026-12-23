/**
 * Server-side message dictionary (en / zh / th) for text the server renders
 * itself: notifications (in-app rows, emails, IM group bots), password-reset
 * email, anomaly headlines/details, AI labels and errors, and the regulatory
 * calendar.
 *
 * Pure module — no DB, no env. DB-aware locale resolution (user.locale →
 * Accept-Language → org market default → en) lives in server/tenancy/orgSettings.ts.
 *
 * Rules:
 *  - `en` is the source of truth and `zh` must have exactly the same keys
 *    (enforced by src/test/unit/server-i18n.test.ts).
 *  - `th` is best-effort; missing keys fall back to `en`.
 *  - Placeholders are `{name}`. When params.count === 1 and a `<key>_one`
 *    entry exists it is used instead of `<key>` (English pluralisation).
 */

import { ERRORS_EN, ERRORS_ZH } from './errors/index.js'

export type Locale = 'en' | 'zh' | 'th'
export const SUPPORTED_LOCALES = ['en', 'zh', 'th'] as const satisfies readonly Locale[]

/** Normalise any BCP-47-ish tag ('zh-CN', 'zh_Hans', 'th-TH', 'en-GB') to a supported locale. */
export function normalizeLocale(raw: unknown): Locale | null {
  if (typeof raw !== 'string') return null
  const tag = raw.trim().toLowerCase().replace('_', '-')
  if (!tag) return null
  if (tag === 'zh' || tag.startsWith('zh-')) {
    // Traditional-script tags are not supported yet; Simplified is the closest.
    return 'zh'
  }
  if (tag === 'th' || tag.startsWith('th-')) return 'th'
  if (tag === 'en' || tag.startsWith('en-')) return 'en'
  return null
}

/**
 * Parse an Accept-Language header and return the best supported locale,
 * honouring q-values. `*` and unsupported tags are ignored.
 */
export function parseAcceptLanguage(header: unknown): Locale | null {
  const raw: unknown = Array.isArray(header) ? (header as unknown[])[0] : header
  if (typeof raw !== 'string' || !raw.trim()) return null
  const entries = raw.split(',').map((part, idx) => {
    const [tag = '', ...params] = part.trim().split(';')
    let q = 1
    for (const p of params) {
      const m = /^\s*q\s*=\s*([0-9.]+)\s*$/.exec(p)
      if (m) q = Number(m[1])
    }
    return { tag: tag.trim(), q: Number.isFinite(q) ? q : 0, idx }
  })
  entries.sort((a, b) => b.q - a.q || a.idx - b.idx)
  for (const e of entries) {
    if (e.q <= 0) continue
    const loc = normalizeLocale(e.tag)
    if (loc) return loc
  }
  return null
}

export type Market = 'global' | 'cn'

/** Default locale for an org market when nothing more specific is known. */
export function marketDefaultLocale(market: Market | null | undefined): Locale {
  return market === 'cn' ? 'zh' : 'en'
}

/** Header the web app sends with the language its screen is in (see `uiLanguageOf`). */
export const UI_LANGUAGE_HEADER = 'x-ui-language'

/** The language of the screen that made this request, when the web app says so. */
export function uiLanguageOf(headers: Record<string, unknown> | undefined): string | undefined {
  const raw = headers?.[UI_LANGUAGE_HEADER]
  const value: unknown = Array.isArray(raw) ? (raw as unknown[])[0] : raw
  return typeof value === 'string' && value.trim() ? value : undefined
}

/**
 * Resolution order: the screen's language (web app requests) → user.locale →
 * Accept-Language header → org market default (zh for market 'cn') → en.
 *
 * The screen's language comes first so an answer is always in the language the
 * person is reading: someone who saved 中文 and then switches the screen to
 * English gets English errors and labels at once, not a mix. users.locale
 * still decides everything sent outside a request (e-mail, IM, digests) and
 * the answer to clients that do not say what they display (API keys, links).
 */
export function resolveLocale(input: {
  uiLanguage?: unknown
  userLocale?: unknown
  acceptLanguage?: unknown
  market?: Market | null
}): Locale {
  return (
    normalizeLocale(input.uiLanguage) ??
    normalizeLocale(input.userLocale) ??
    parseAcceptLanguage(input.acceptLanguage) ??
    marketDefaultLocale(input.market ?? null)
  )
}

/** BCP-47 tag for Intl APIs and `Content-Language`. */
export function intlTag(locale: Locale): string {
  return locale === 'zh' ? 'zh-CN' : locale === 'th' ? 'th-TH' : 'en-GB'
}

// ─────────────────────────────────────────────────────────────────────────
// Dictionaries
// ─────────────────────────────────────────────────────────────────────────

const en = {
  // Client-visible API errors (server/i18n/errors.ts)
  ...ERRORS_EN,

  // Shared chrome
  'common.tbd': 'TBD',
  'email.cta': 'Open Nexus',
  'email.footer': 'Nexus — Sustainability Intelligence Platform · by Aeiforo',
  'im.link_label': 'View in Nexus',
  'im.channel.dingtalk': 'DingTalk',
  'im.channel.feishu': 'Feishu',
  'im.channel.wecom': 'WeCom',

  // Assignment notifications (api/org.ts)
  'notify.assignment_created.subject': 'New assignment · {code}',
  'notify.assignment_created.body': '{item} — due {due}',
  'notify.assignment_bulk_created.subject': '{count} {framework} items assigned to you',
  'notify.assignment_bulk_created.subject_one': '{count} {framework} item assigned to you',
  'notify.assignment_bulk_created.body':
    "You've been assigned {count} disclosures. Open My Tasks to start entering data.",
  'notify.assignment_bulk_created.body_due':
    "You've been assigned {count} disclosures, due {due}. Open My Tasks to start entering data.",
  'notify.comment.subject': '{actor} commented on {code}',
  'notify.comment.body': '{text}',
  'notify.mention.subject': '{actor} mentioned you on {code}',
  'notify.mention.body': '{text}',
  'notify.review_request.subject': '{actor} requested a review on {code}',
  'notify.review_request.body': '{text}',

  // Status transitions (api/org.ts emitStatusTransitionNotifications)
  'notify.status.review_requested.subject': 'Review requested · {ref}',
  'notify.status.review_requested.body': '{assignee} submitted a value for review.',
  'notify.status.approval_requested.subject': 'Approval needed · {ref}',
  'notify.status.approval_requested.body': 'A subsidiary lead passed this figure on for group approval.',
  'notify.status.approved.subject': 'Approved · {ref}',
  'notify.status.approved.body': 'Your submission was approved by the sustainability officer.',
  'notify.status.rejected.subject': 'Sent back · {ref}',
  'notify.status.rejected.body': '{comment}',
  'notify.status.rejected.body_default': 'Please review and resubmit.',

  // Reminders, 催办 and escalation (server/collection/collection.ts chase-assignment, server/collection/escalation.ts)
  'notify.chase.subject': 'Reminder from {actor} · {code}',
  'notify.chase.body': '{actor} is waiting on {item} (due {due}).',
  'notify.chase.body_note': '{actor} is waiting on {item} (due {due}): {note}',
  'notify.reminder.due_soon_7.subject': 'Due in 7 days · {code}',
  'notify.reminder.due_soon_7.body': '{item} is due on {due}.',
  'notify.reminder.due_soon_1.subject': 'Due tomorrow · {code}',
  'notify.reminder.due_soon_1.body': '{item} is due on {due}.',
  'notify.reminder.overdue.subject': 'Overdue · {code}',
  'notify.reminder.overdue.body': '{item} was due on {due} ({days} days ago). Please submit it.',
  'notify.reminder.review_pending.subject': 'Waiting for your review · {code}',
  'notify.reminder.review_pending.body': '{assignee} submitted {item} {days} days ago.',
  'notify.reminder.approval_pending.subject': 'Waiting for your approval · {code}',
  'notify.reminder.approval_pending.body': '{item} was reviewed {days} days ago and needs approval.',
  'notify.reminder.escalated_reviewer.subject': 'Escalation: overdue in your area · {code}',
  'notify.reminder.escalated_reviewer.body':
    '{assignee} has not submitted {item}. It was due on {due} ({days} days overdue).',
  'notify.reminder.escalated_owner.subject': 'Escalation: {days} days overdue · {code}',
  'notify.reminder.escalated_owner.body': '{item} ({assignee}) was due on {due}. Follow up or reassign it.',

  // Workflow engine (api/workflow/index.ts) — matched from the exact English
  // strings that caller passes today (see LEGACY_PHRASES below).
  'notify.workflow.review_requested.subject': 'Review requested',
  'notify.workflow.review_requested.body': 'A submission is waiting on you.',
  'notify.workflow.approval_requested.subject': 'Approval needed',
  'notify.workflow.approval_requested.body': 'A reviewed submission is ready for approval.',
  'notify.workflow.rejected.subject': 'Sent back',
  'notify.workflow.approved.subject': 'Approved',
  'notify.workflow.approved.body': 'Your submission was approved.',

  // Webhook test
  'notify.webhook_test.subject': 'Nexus test message',
  'notify.webhook_test.body': 'This {channel} group bot is connected to {org}. Notifications will appear here.',

  // Password reset email (api/auth/forgot-password.ts)
  'email.password_reset.subject': 'Reset your Nexus password',
  'email.password_reset.heading': 'Reset your password',
  'email.password_reset.greeting': 'Hi {name},',
  'email.password_reset.intro':
    'We received a request to reset your Nexus password. Click the button below to choose a new one. The link expires in 30 minutes.',
  'email.password_reset.cta': 'Reset password',
  'email.password_reset.ignore':
    "If you didn't request this, you can safely ignore this email — your password won't change.",
  'email.password_reset.direct_link': 'Direct link: {url}',
  'email.password_reset.text':
    "Reset your Nexus password: {url}\n\nThe link expires in 30 minutes. If you didn't request this, ignore this email.",
  'email.invite.subject': 'You have been invited to {org} on Nexus',
  'email.invite.heading': 'Join {org} on Nexus',
  'email.invite.greeting': 'Hello {name},',
  'email.invite.intro':
    '{inviter} has invited you to join {org} as {role}. Set your name and password to accept the invitation.',
  'email.invite.cta': 'Accept invitation',
  'email.invite.expiry':
    'This link expires on {date}. If you were not expecting this invitation, you can ignore this email.',
  'email.invite.direct_link': 'Direct link: {url}',
  'email.invite.text':
    '{inviter} has invited you to join {org} on Nexus as {role}. Accept the invitation: {url}\n\nThe link expires on {date}.',
  'notify.kickoff.subject': 'Data collection for {year} has started',
  'notify.kickoff.body': 'You have {count} indicators to complete. The first deadline is {due}.',
  'notify.support_request.subject': 'Nexus support has requested access',
  'notify.support_request.body':
    '{operator} requested read-only support access for {minutes} minutes. Reason: {reason}',
  // Brand line in every email footer (server/notify/email.ts brandedEmail)
  'email.brand_line': 'Nexus · powered by Aeiforo · in partnership with SmartESG',
  'market.global': 'Global',
  'market.cn': 'Mainland China',
  'signup_source.operator': 'Provisioned by Nexus',
  'signup_source.self_serve': 'Self-serve sign-up',

  // Self-serve sign-up (api/auth/signup.ts)
  'email.signup_code.subject': '{code} is your Nexus verification code',
  'email.signup_code.heading': 'Confirm your email address',
  'email.signup_code.greeting': 'Hello {name},',
  'email.signup_code.intro': 'Enter this code to finish creating {company} on Nexus. It expires in {minutes} minutes.',
  'email.signup_code.ignore':
    "If you didn't sign up for Nexus, ignore this email. No account is created without this code.",
  'email.signup_exists.subject': 'You already have a Nexus account',
  'email.signup_exists.heading': 'You already have an account',
  'email.signup_exists.greeting': 'Hello {name},',
  'email.signup_exists.intro':
    'Someone tried to create a new Nexus organisation with this email address. An account already exists for it, so nothing new was created.',
  'email.signup_exists.cta': 'Sign in',
  'email.signup_exists.reset': 'Forgotten your password? Reset it here: {url}',
  'email.signup_exists.ignore': "If this wasn't you, you can ignore this email.",
  'signup.region_unavailable': 'Sign-up is not available on this deployment. Please contact Nexus support.',
  'signup.invalid_input': 'Check the highlighted fields.',

  // Trial and the full platform (server/auth/principal.ts, api/billing.ts, api/cron/trial.ts, api/platform/upgrade-requests.ts)
  'trial.read_only':
    'Your trial has ended, so this organisation is read-only. Request the full platform to make changes.',
  'billing.request_open': 'A request for the full platform is already open for this organisation.',
  'billing.already_full': 'This organisation already has the full platform.',
  'email.sales_alert.subject': 'Full platform requested · {org}',
  'email.sales_alert.heading': '{org} wants the full platform',
  'email.sales_alert.intro':
    '{requester} ({email}) asked to move {org} from the trial to the full platform. Contact them to agree terms, then convert the organisation in the console.',
  'email.sales_alert.cta': 'Open the console',
  'email.sales_alert.trial_expired': 'Trial ended (read-only)',
  'email.sales_alert.days_left': '{count} days left',
  'email.sales_alert.days_left_one': '{count} day left',
  'email.sales_alert.no_end': 'No end date',
  'email.sales_alert.row.org': 'Organisation',
  'email.sales_alert.row.requester': 'Requested by',
  'email.sales_alert.row.email': 'Email',
  'email.sales_alert.row.phone': 'Phone',
  'email.sales_alert.row.seats': 'Estimated users',
  'email.sales_alert.row.market': 'Market',
  'email.sales_alert.row.source': 'Created by',
  'email.sales_alert.row.trial_started': 'Trial started',
  'email.sales_alert.row.trial_ends': 'Trial ends',
  'email.sales_alert.row.trial_state': 'Trial status',
  'email.request_received.subject': 'We have received your request for the full Nexus platform',
  'email.request_received.heading': 'Request received',
  'email.request_received.greeting': 'Hello {name},',
  'email.request_received.intro':
    'Thank you. Your request to move {org} to the full Nexus platform has reached our team, and we will be in touch shortly.',
  'email.request_received.trial_note': 'Your trial continues until {date}, and nothing changes in the meantime.',
  'email.request_received.expired_note':
    'Your organisation stays read-only until the full platform is activated. All of your data is kept.',
  'email.request_received.cta': 'View your request',
  'email.trial.greeting': 'Hello {name},',
  'email.trial.cta': 'Request full platform',
  'email.trial.already_requested': 'You have already requested the full platform. Our team will be in touch.',
  'email.trial_reminder.subject': 'Your Nexus trial ends in {count} days',
  'email.trial_reminder.subject_one': 'Your Nexus trial ends in {count} day',
  'email.trial_reminder.heading': 'Your trial ends on {date}',
  'email.trial_reminder.intro':
    '{org} has {count} days left on its Nexus trial. Everything you have set up and collected stays in place. To keep working without interruption, request the full platform.',
  'email.trial_reminder.intro_one':
    '{org} has {count} day left on its Nexus trial. Everything you have set up and collected stays in place. To keep working without interruption, request the full platform.',
  'email.trial_reminder.after':
    'When the trial ends, the organisation becomes read-only: everyone can still sign in, view and export data, but nothing can be changed.',
  'email.trial_expired.subject': 'Your Nexus trial has ended',
  'email.trial_expired.heading': 'Your trial has ended',
  'email.trial_expired.intro':
    'The trial for {org} ended on {date}. The organisation is now read-only: everyone can still sign in, view and export data, but changes are paused. Nothing has been deleted.',
  'email.full_platform_active.subject': 'The full Nexus platform is now active for {org}',
  'email.full_platform_active.heading': 'Welcome to the full platform',
  'email.full_platform_active.greeting': 'Hello {name},',
  'email.full_platform_active.intro':
    '{org} now has the full Nexus platform. The trial has ended and everyone in your organisation can carry on where they left off.',
  'notify.trial_reminder.subject': 'Trial ends in {count} days',
  'notify.trial_reminder.subject_one': 'Trial ends in {count} day',
  'notify.trial_reminder.body': 'Request the full platform to keep working without interruption.',
  'notify.trial_expired.subject': 'Your trial has ended',
  'notify.trial_expired.body': 'The organisation is read-only. Request the full platform to continue making changes.',
  'notify.full_platform_requested.subject': 'Full platform requested',
  'notify.full_platform_requested.body': '{requester} requested the full platform for {org}.',
  'notify.full_platform_active.subject': 'Full platform activated',
  'notify.full_platform_active.body': '{org} now has the full Nexus platform.',

  // AI
  'ai.disabled': 'AI features are disabled for this organisation. An administrator can turn them on in Settings.',
  'ai.label': 'AI-generated content — review before use',
  'ai.tool.get_overview': 'Reading the emissions overview',
  'ai.tool.list_my_work': 'Reading your tasks',
  'ai.tool.list_assignments': 'Reading assignments',
  'ai.tool.get_assignment': 'Opening the assignment',
  'ai.tool.list_approved_values': 'Reading approved values',
  'ai.tool.list_disclosures': 'Reading the disclosure list',
  'ai.tool.list_anomalies': 'Running the data checks',
  'ai.tool.list_evidence': 'Reading the evidence list',
  'ai.tool.search_emission_factors': 'Searching emission factors',
  'ai.tool.list_audit_entries': 'Reading the activity history',
  'ai.tool.list_reports': 'Reading reports',
  'ai.tool.result.count': '{count} found',
  'ai.tool.result.none': 'Nothing found',
  'ai.tool.result.denied': 'No access',
  'ai.tool.result.error': 'Could not be read',
  'ai.tool.result.invalid': 'Request not understood',
  'ai.action.my_tasks': 'Open my tasks',
  'ai.action.assignment': 'Open {code}',
  'ai.action.review_queue': 'Open the review queue',
  'ai.action.approval_queue': 'Open the approval queue',
  'ai.action.anomalies': 'Open data checks',
  'ai.action.reports': 'Open reports',
  'ai.action.report': 'Open {title}',
  'ai.action.ef_library': 'Open the emission factor library',
  'ai.action.audit': 'Open the activity history',
  'ai.action.analytics': 'Open analytics',
  'ai.action.disclosures': 'Open the disclosure index',
  'ai.assistant.insufficient': 'There is not enough data in Nexus to answer this.',
  'ai.assistant.max_steps': 'I could not finish looking this up within the step limit. Try a narrower question.',
  'ai.assistant.refused': 'I cannot help with that request.',
  'ai.assistant.failed': 'The AI service did not complete the request. Try again shortly.',
  'ai.assistant.timeout': 'This took too long and was stopped. Try a narrower question.',
  'ai.metric.total_emissions': 'Total emissions, {year}',
  'ai.metric.scope': 'Scope {scope} emissions, {year}',
  'ai.metric.facility_count': 'Active facilities',
  'ai.metric.yoy_change': 'Change in total emissions against {year}',
  'ai.metric.intensity': 'Emissions intensity, {year}',
  'ai.metric.verified': 'Verified data points',
  'ai.metric.facility_total': '{name}: total emissions, {year}',
  'ai.fact.value': 'Reported value',
  'ai.fact.narrative': 'Submitted narrative',
  'ai.fact.status': 'Status',
  'ai.fact.entry_mode': 'How it was entered',
  'ai.fact.prior': 'Value in {year}',
  'ai.fact.change': 'Change against {year}',
  'ai.fact.evidence': 'Evidence attached',
  'ai.fact.evidence_file': 'Evidence file',
  'ai.fact.check': 'Data check',
  'ai.fact.comment': 'Contributor comment',
  'ai.fact.approval': 'Current approval',
  'ai.fact.submission': 'Submission',
  'ai.status.not_started': 'Not started',
  'ai.status.in_progress': 'In progress',
  'ai.status.submitted': 'Awaiting review',
  'ai.status.reviewed': 'Awaiting approval',
  'ai.status.approved': 'Approved',
  'ai.status.rejected': 'Returned',

  // Anomaly engine (server/analytics/anomalies.ts)
  'anomaly.missing_evidence.headline': 'No evidence attached for {code}',
  'anomaly.missing_evidence.detail':
    'Status is "{status}" but no evidence file is on the record. Audit will fail without supporting documentation.',
  // Workflow status as it reads inside anomaly sentences (lower case in English: 'Status is "approved"').
  'anomaly.status.submitted': 'submitted',
  'anomaly.status.reviewed': 'reviewed',
  'anomaly.status.approved': 'approved',
  'anomaly.narrative_gap.headline': 'Narrative approved but empty — {code}',
  'anomaly.narrative_gap.detail':
    'Disclosure marked approved with no narrative body. This will not appear in the published report.',
  'anomaly.late_submission.headline': 'Submitted {count} days after due date',
  'anomaly.late_submission.headline_one': 'Submitted {count} day after due date',
  'anomaly.late_submission.detail': 'Due {due}, submitted {submitted}. Track for process improvement.',
  'anomaly.unit_change.headline': 'Unit changed: "{from}" → "{to}"',
  'anomaly.unit_change.detail':
    'Historical filings used "{from}" for this disclosure. Current entry uses "{to}". Confirm unit conversion was applied.',
  'anomaly.yoy_spike.headline': '{delta} vs FY{year}',
  'anomaly.yoy_spike.detail_critical':
    'Current {current} vs prior year {prior} — a {delta} change. Confirm whether this reflects a genuine change (restatement, boundary change, major project) or a data error.',
  'anomaly.yoy_spike.detail_warn':
    'Current {current} vs prior year {prior}. Variance above the 20% review threshold — recommend a short justification.',
  'anomaly.magnitude_jump.headline': '{ratio}× vs historical average',
  'anomaly.magnitude_jump.detail':
    'Current {current} is {ratio}× the 4yr average ({avg}). Often indicates a unit typo (tonnes vs kg, m³ vs litres).',
  'anomaly.z_score_outlier.headline_critical': '|z-score| = {z} — extreme outlier',
  'anomaly.z_score_outlier.detail_critical':
    'Value sits {z} standard deviations from the {years}-year mean of {avg} (σ={sd}). Extremely unlikely without a structural change.',
  'anomaly.z_score_outlier.headline_warn': '|z-score| = {z}',
  'anomaly.z_score_outlier.detail_warn': '{z}σ from the {years}-year mean. Worth a sanity check.',
  'anomaly.trend_break.headline_rising': 'Breaks a 3-year rising trend',
  'anomaly.trend_break.detail_rising':
    'Previous 3 years rose monotonically. Current value ({current}) reverses the trend. Good news if genuine — worth narrating.',
  'anomaly.trend_break.headline_falling': 'Breaks a 3-year downward trend',
  'anomaly.trend_break.detail_falling':
    'Previous 3 years fell monotonically. Current ({current}) reverses the trend upward. Usually worth explaining.',
  'anomaly.peer_deviation.headline_higher': 'Higher than peer plants (z={z})',
  'anomaly.peer_deviation.headline_lower': 'Lower than peer plants (z={z})',
  'anomaly.peer_deviation.detail':
    'Value sits {absz}σ from the peer plant mean ({avg}). May reflect a real operating difference or a reporting boundary mismatch.',
  'anomaly.label.yoy_spike': 'YoY spike',
  'anomaly.label.magnitude_jump': 'Magnitude jump',
  'anomaly.label.z_score_outlier': 'Statistical outlier',
  'anomaly.label.trend_break': 'Trend break',
  'anomaly.label.unit_change': 'Unit change',
  'anomaly.label.missing_evidence': 'Missing evidence',
  'anomaly.label.late_submission': 'Late submission',
  'anomaly.label.narrative_gap': 'Narrative gap',
  'anomaly.label.peer_deviation': 'Peer deviation',

  // Regulatory calendar (api/regulatory-calendar.ts)
  'calendar.cn_exchange_report.title': 'FY{fy} sustainability report with annual report (SSE / SZSE / BSE)',
  'calendar.cn_exchange_report.detail':
    'Exchange Self-Regulatory Guidelines — Sustainability Report (Trial): disclose together with the FY{fy} annual report, no later than 30 April {due_year}.',
  'calendar.hkex_esg.title': 'HKEX ESG report published with the FY{fy} annual report',
  'calendar.hkex_esg.detail':
    'Appendix C2 — the ESG report (including Part D climate disclosures) is published at the same time as the annual report; Main Board annual reports are due within four months of the financial year end.',
  'calendar.cn_ets.title': 'National carbon market: annual emissions report, verification and allowance surrender',
  'calendar.cn_ets.detail':
    'Covered entities submit the annual emissions report, complete third-party verification and surrender allowances for the compliance year.',
  'calendar.cn_ets.note': 'Per MEE annual notice',
  'calendar.cn_env_disclosure.title': 'Annual statutory environmental information disclosure for FY{fy}',
  'calendar.cn_env_disclosure.detail':
    'Entities in scope of the MEE disclosure measures publish their annual environmental information report for the prior calendar year in the provincial disclosure system.',
  'calendar.cn_env_disclosure.note':
    'By 15 March under MEE Order No. 24 (amended September 2026 — confirm against the current text and provincial notice)',
  'calendar.cn_csds.title': 'MOF CSDS Climate Standard (Trial): voluntary adoption',
  'calendar.cn_csds.detail':
    'The Ministry of Finance climate standard currently applies on a voluntary basis; map existing exchange / IFRS S2 disclosures ahead of mandatory phase-in.',
  'calendar.cn_csds.note': 'Voluntary — no fixed date',
  'calendar.csrd.title': 'CSRD sustainability statement in the FY{fy} management report',
  'calendar.csrd.detail':
    'ESRS sustainability statement with limited assurance, published in the annual financial report. Listed issuers publish within four months of year end (Transparency Directive); wave timing follows the 2025 “stop-the-clock” amendment.',
  'calendar.issb.title': 'IFRS S1 / S2 disclosures with FY{fy} financial statements',
  'calendar.issb.detail':
    'IFRS S1 requires sustainability-related financial disclosures to be reported at the same time as the related financial statements; the effective date depends on jurisdictional adoption.',
  'calendar.issb.note': 'Same time as the financial statements',
  'calendar.cdp.title': 'CDP annual disclosure cycle',
  'calendar.cdp.detail': 'Respond to the CDP questionnaire during the annual disclosure window.',
  'calendar.cdp.note': 'Per CDP annual timeline',
  'calendar.tcfd.title': 'TCFD-aligned climate disclosures in the FY{fy} annual report',
  'calendar.tcfd.detail':
    'TCFD recommendations are now monitored by the ISSB; disclose in the annual report where your jurisdiction or listing venue requires it.',
  'calendar.tcfd.note': 'With the annual report',
} as const

export type MessageKey = keyof typeof en
type Dict = Record<MessageKey, string>

const zh: Dict = {
  ...ERRORS_ZH,
  'common.tbd': '待定',
  'email.cta': '打开 Nexus',
  'email.footer': 'Nexus · 可持续发展智能平台 · Aeiforo 出品',
  'im.link_label': '在 Nexus 中查看',
  'im.channel.dingtalk': '钉钉',
  'im.channel.feishu': '飞书',
  'im.channel.wecom': '企业微信',

  'notify.assignment_created.subject': '新填报任务 · {code}',
  'notify.assignment_created.body': '{item} · 截止日期 {due}',
  'notify.assignment_bulk_created.subject': '您有 {count} 项 {framework} 填报任务',
  'notify.assignment_bulk_created.subject_one': '您有 {count} 项 {framework} 填报任务',
  'notify.assignment_bulk_created.body': '已为您分配 {count} 项填报任务，请打开“我的待办”开始填报。',
  'notify.assignment_bulk_created.body_due':
    '已为您分配 {count} 项填报任务，截止日期 {due}，请打开“我的待办”开始填报。',
  'notify.comment.subject': '{actor}评论了 {code}',
  'notify.comment.body': '{text}',
  'notify.mention.subject': '{actor}在 {code} 中提到了您',
  'notify.mention.body': '{text}',
  'notify.review_request.subject': '{actor}请求审核 {code}',
  'notify.review_request.body': '{text}',

  'notify.status.review_requested.subject': '待审核 · {ref}',
  'notify.status.review_requested.body': '{assignee}已提交数据，待审核。',
  'notify.status.approval_requested.subject': '待审批 · {ref}',
  'notify.status.approval_requested.body': '二级单位负责人已审核通过，现提交集团审批。',
  'notify.status.approved.subject': '已通过 · {ref}',
  'notify.status.approved.body': '您提交的数据已由集团可持续发展负责人审批通过。',
  'notify.status.rejected.subject': '已退回 · {ref}',
  'notify.status.rejected.body': '{comment}',
  'notify.status.rejected.body_default': '请检查后重新提交。',

  'notify.chase.subject': '{actor}催办 · {code}',
  'notify.chase.body': '{actor}正在等待“{item}”（截止日期 {due}），请尽快处理。',
  'notify.chase.body_note': '{actor}正在等待“{item}”（截止日期 {due}）：{note}',
  'notify.reminder.due_soon_7.subject': '7 天后截止 · {code}',
  'notify.reminder.due_soon_7.body': '“{item}”将于 {due} 截止。',
  'notify.reminder.due_soon_1.subject': '明日截止 · {code}',
  'notify.reminder.due_soon_1.body': '“{item}”将于 {due} 截止。',
  'notify.reminder.overdue.subject': '已逾期 · {code}',
  'notify.reminder.overdue.body': '“{item}”已于 {due} 截止（逾期 {days} 天），请尽快提交。',
  'notify.reminder.review_pending.subject': '待您审核 · {code}',
  'notify.reminder.review_pending.body': '{assignee}已于 {days} 天前提交“{item}”。',
  'notify.reminder.approval_pending.subject': '待您审批 · {code}',
  'notify.reminder.approval_pending.body': '“{item}”已于 {days} 天前审核通过，待审批。',
  'notify.reminder.escalated_reviewer.subject': '逾期督办 · {code}',
  'notify.reminder.escalated_reviewer.body': '{assignee}尚未提交“{item}”，截止日期 {due}，已逾期 {days} 天。',
  'notify.reminder.escalated_owner.subject': '逾期 {days} 天 · {code}',
  'notify.reminder.escalated_owner.body': '“{item}”（{assignee}）截止日期 {due}，请督办或重新分配。',

  'notify.workflow.review_requested.subject': '待审核',
  'notify.workflow.review_requested.body': '有一项提交待您审核。',
  'notify.workflow.approval_requested.subject': '待审批',
  'notify.workflow.approval_requested.body': '有一项已审核通过的提交待审批。',
  'notify.workflow.rejected.subject': '已退回',
  'notify.workflow.approved.subject': '已通过',
  'notify.workflow.approved.body': '您提交的数据已通过审批。',

  'notify.webhook_test.subject': 'Nexus 测试消息',
  'notify.webhook_test.body': '此{channel}群机器人已接入 {org}，消息将发送到本群。',

  'email.password_reset.subject': '重置您的 Nexus 密码',
  'email.password_reset.heading': '重置密码',
  'email.password_reset.greeting': '{name}，您好：',
  'email.password_reset.intro': '我们收到了重置您 Nexus 密码的请求。请点击下方按钮设置新密码，链接将在 30 分钟后失效。',
  'email.password_reset.cta': '重置密码',
  'email.password_reset.ignore': '如果这不是您本人的操作，请忽略此邮件，您的密码不会改变。',
  'email.password_reset.direct_link': '直接链接：{url}',
  'email.password_reset.text':
    '重置您的 Nexus 密码：{url}\n\n链接将在 30 分钟后失效。如果这不是您本人的操作，请忽略此邮件。',
  'email.invite.subject': '邀请您加入 Nexus 上的{org}',
  'email.invite.heading': '加入{org}',
  'email.invite.greeting': '{name}，您好：',
  'email.invite.intro': '{inviter}邀请您以“{role}”身份加入{org}。请设置姓名和密码以接受邀请。',
  'email.invite.cta': '接受邀请',
  'email.invite.expiry': '链接将于 {date} 失效。如果您并未期待此邀请，请忽略此邮件。',
  'email.invite.direct_link': '直接链接：{url}',
  'email.invite.text': '{inviter}邀请您以“{role}”身份加入 Nexus 上的{org}。接受邀请：{url}\n\n链接将于 {date} 失效。',
  'notify.kickoff.subject': '{year} 年度填报已启动',
  'notify.kickoff.body': '您有 {count} 项指标待填报，最早截止日期为 {due}。',
  'notify.support_request.subject': 'Nexus 支持人员申请访问',
  'notify.support_request.body': '{operator}申请 {minutes} 分钟只读支持访问。原因：{reason}',
  'email.brand_line': 'Nexus · 由 Aeiforo 提供技术支持 · 合作伙伴 SmartESG',
  'market.global': '全球',
  'market.cn': '中国内地',
  'signup_source.operator': '由 Nexus 开通',
  'signup_source.self_serve': '自助注册',

  'email.signup_code.subject': 'Nexus 验证码：{code}',
  'email.signup_code.heading': '验证您的邮箱',
  'email.signup_code.greeting': '{name}，您好：',
  'email.signup_code.intro': '请输入以下验证码，完成在 Nexus 上创建“{company}”组织。验证码 {minutes} 分钟内有效。',
  'email.signup_code.ignore': '如果这不是您本人的操作，请忽略此邮件。没有验证码，系统不会创建任何账号。',
  'email.signup_exists.subject': '您已拥有 Nexus 账号',
  'email.signup_exists.heading': '您已拥有账号',
  'email.signup_exists.greeting': '{name}，您好：',
  'email.signup_exists.intro': '有人使用此邮箱地址申请创建新的 Nexus 组织。该邮箱已有账号，因此未创建新组织。',
  'email.signup_exists.cta': '登录',
  'email.signup_exists.reset': '忘记密码？可在此重置：{url}',
  'email.signup_exists.ignore': '如果这不是您本人的操作，请忽略此邮件。',
  'signup.region_unavailable': '当前部署暂不支持注册，请联系 Nexus 支持团队。',
  'signup.invalid_input': '请检查标记的字段。',

  'trial.read_only': '试用期已结束，组织当前为只读状态。如需继续编辑，请申请开通正式版。',
  'billing.request_open': '该组织已有一项正式版开通申请正在处理。',
  'billing.already_full': '该组织已开通正式版。',
  'email.sales_alert.subject': '正式版开通申请 · {org}',
  'email.sales_alert.heading': '{org}申请开通正式版',
  'email.sales_alert.intro':
    '{requester}（{email}）申请将{org}从试用版转为正式版。请与对方联系确认合作条款，然后在运营控制台中开通。',
  'email.sales_alert.cta': '打开运营控制台',
  'email.sales_alert.trial_expired': '试用期已结束（只读）',
  'email.sales_alert.days_left': '剩余 {count} 天',
  'email.sales_alert.days_left_one': '剩余 {count} 天',
  'email.sales_alert.no_end': '无结束日期',
  'email.sales_alert.row.org': '组织',
  'email.sales_alert.row.requester': '申请人',
  'email.sales_alert.row.email': '邮箱',
  'email.sales_alert.row.phone': '电话',
  'email.sales_alert.row.seats': '预计用户数',
  'email.sales_alert.row.market': '市场',
  'email.sales_alert.row.source': '创建方式',
  'email.sales_alert.row.trial_started': '试用开始',
  'email.sales_alert.row.trial_ends': '试用结束',
  'email.sales_alert.row.trial_state': '试用状态',
  'email.request_received.subject': '我们已收到您开通 Nexus 正式版的申请',
  'email.request_received.heading': '申请已收到',
  'email.request_received.greeting': '{name}，您好：',
  'email.request_received.intro': '感谢您的申请。我们已收到为{org}开通 Nexus 正式版的申请，团队将尽快与您联系。',
  'email.request_received.trial_note': '您的试用期持续至{date}，在此期间一切照常。',
  'email.request_received.expired_note': '在开通正式版之前，组织将保持只读状态，所有数据均会完整保留。',
  'email.request_received.cta': '查看申请',
  'email.trial.greeting': '{name}，您好：',
  'email.trial.cta': '申请开通正式版',
  'email.trial.already_requested': '您已提交正式版开通申请，我们的团队将尽快与您联系。',
  'email.trial_reminder.subject': '您的 Nexus 试用期将在 {count} 天后结束',
  'email.trial_reminder.subject_one': '您的 Nexus 试用期将在 {count} 天后结束',
  'email.trial_reminder.heading': '试用期将于{date}结束',
  'email.trial_reminder.intro':
    '{org}的 Nexus 试用期还剩 {count} 天。已完成的设置和已填报的数据都会保留。如需继续使用，请申请开通正式版。',
  'email.trial_reminder.intro_one':
    '{org}的 Nexus 试用期还剩 {count} 天。已完成的设置和已填报的数据都会保留。如需继续使用，请申请开通正式版。',
  'email.trial_reminder.after': '试用期结束后，组织将转为只读：成员仍可登录、查看和导出数据，但无法修改。',
  'email.trial_expired.subject': '您的 Nexus 试用期已结束',
  'email.trial_expired.heading': '试用期已结束',
  'email.trial_expired.intro':
    '{org}的试用期已于{date}结束。组织现为只读状态：成员仍可登录、查看和导出数据，但暂时无法修改。所有数据均未删除。',
  'email.full_platform_active.subject': '{org}已开通 Nexus 正式版',
  'email.full_platform_active.heading': '欢迎使用正式版',
  'email.full_platform_active.greeting': '{name}，您好：',
  'email.full_platform_active.intro': '{org}已开通 Nexus 正式版，试用限制已解除，组织成员可继续此前的工作。',
  'notify.trial_reminder.subject': '试用期剩余 {count} 天',
  'notify.trial_reminder.subject_one': '试用期剩余 {count} 天',
  'notify.trial_reminder.body': '如需继续使用，请申请开通正式版。',
  'notify.trial_expired.subject': '试用期已结束',
  'notify.trial_expired.body': '组织当前为只读状态。如需继续编辑，请申请开通正式版。',
  'notify.full_platform_requested.subject': '已申请开通正式版',
  'notify.full_platform_requested.body': '{requester}已为{org}申请开通正式版。',
  'notify.full_platform_active.subject': '正式版已开通',
  'notify.full_platform_active.body': '{org}已开通 Nexus 正式版。',

  'ai.disabled': '本组织已关闭人工智能功能。管理员可在“设置”中开启。',
  'ai.label': '本内容由人工智能生成，使用前请审核',
  'ai.tool.get_overview': '读取排放概览',
  'ai.tool.list_my_work': '读取我的待办',
  'ai.tool.list_assignments': '读取填报任务',
  'ai.tool.get_assignment': '查看填报任务',
  'ai.tool.list_approved_values': '读取已通过数据',
  'ai.tool.list_disclosures': '读取披露项清单',
  'ai.tool.list_anomalies': '运行智能校验',
  'ai.tool.list_evidence': '读取佐证材料清单',
  'ai.tool.search_emission_factors': '检索排放因子',
  'ai.tool.list_audit_entries': '读取操作日志',
  'ai.tool.list_reports': '读取报告',
  'ai.tool.result.count': '共 {count} 项',
  'ai.tool.result.none': '暂无数据',
  'ai.tool.result.denied': '无访问权限',
  'ai.tool.result.error': '读取失败',
  'ai.tool.result.invalid': '请求有误',
  'ai.action.my_tasks': '查看待办',
  'ai.action.assignment': '打开 {code}',
  'ai.action.review_queue': '去审核',
  'ai.action.approval_queue': '去审批',
  'ai.action.anomalies': '查看异常预警',
  'ai.action.reports': '查看报告',
  'ai.action.report': '打开{title}',
  'ai.action.ef_library': '查看排放因子库',
  'ai.action.audit': '查看操作日志',
  'ai.action.analytics': '查看数据洞察',
  'ai.action.disclosures': '查看对标索引表',
  'ai.assistant.insufficient': 'Nexus 中的数据不足以回答这个问题。',
  'ai.assistant.max_steps': '在步骤上限内未能完成查询，请缩小问题范围后重试。',
  'ai.assistant.refused': '这个请求暂时无法处理。',
  'ai.assistant.failed': 'AI 服务未能完成请求，请稍后重试。',
  'ai.assistant.timeout': '本次查询用时过长，已停止。请缩小问题范围后重试。',
  'ai.metric.total_emissions': '{year} 年排放总量',
  'ai.metric.scope': '{year} 年范围{scope} 排放量',
  'ai.metric.facility_count': '在用基地数量',
  'ai.metric.yoy_change': '排放总量较 {year} 年变动',
  'ai.metric.intensity': '{year} 年排放强度',
  'ai.metric.verified': '已核验指标',
  'ai.metric.facility_total': '{name}：{year} 年排放总量',
  'ai.fact.value': '填报值',
  'ai.fact.narrative': '提交的定性披露',
  'ai.fact.status': '状态',
  'ai.fact.entry_mode': '录入方式',
  'ai.fact.prior': '{year} 年数值',
  'ai.fact.change': '较 {year} 年变动',
  'ai.fact.evidence': '佐证材料',
  'ai.fact.evidence_file': '佐证材料文件',
  'ai.fact.check': '智能校验',
  'ai.fact.comment': '填报人备注',
  'ai.fact.approval': '当前审批记录',
  'ai.fact.submission': '提交记录',
  'ai.status.not_started': '未开始',
  'ai.status.in_progress': '填报中',
  'ai.status.submitted': '待审核',
  'ai.status.reviewed': '待审批',
  'ai.status.approved': '已通过',
  'ai.status.rejected': '已退回',

  'anomaly.missing_evidence.headline': '{code} 未附佐证材料',
  'anomaly.missing_evidence.detail': '状态为“{status}”，但记录中没有佐证文件。缺少来源文件将无法通过鉴证。',
  'anomaly.status.submitted': '待审核',
  'anomaly.status.reviewed': '待审批',
  'anomaly.status.approved': '已通过',
  'anomaly.narrative_gap.headline': '定性披露已通过但正文为空：{code}',
  'anomaly.narrative_gap.detail': '该披露项已通过，但没有定性披露正文，不会出现在发布的报告中。',
  'anomaly.late_submission.headline': '逾期 {count} 天提交',
  'anomaly.late_submission.headline_one': '逾期 {count} 天提交',
  'anomaly.late_submission.detail': '截止日期 {due}，提交日期 {submitted}。建议跟踪以改进流程。',
  'anomaly.unit_change.headline': '单位变更：“{from}” → “{to}”',
  'anomaly.unit_change.detail': '该披露项的历史数据使用“{from}”，本次填报使用“{to}”。请确认已完成单位换算。',
  'anomaly.yoy_spike.headline': '较 {year} 年度 {delta}',
  'anomaly.yoy_spike.detail_critical':
    '本期 {current}，上年 {prior}，变动 {delta}。请确认这是真实变化（重述、边界变化、重大项目）还是数据错误。',
  'anomaly.yoy_spike.detail_warn': '本期 {current}，上年 {prior}。变动超过 20% 的审核阈值，建议补充简要说明。',
  'anomaly.magnitude_jump.headline': '为历史均值的 {ratio} 倍',
  'anomaly.magnitude_jump.detail':
    '本期 {current} 为近 4 年均值（{avg}）的 {ratio} 倍，通常是单位填错（吨与千克、立方米与升）。',
  'anomaly.z_score_outlier.headline_critical': '|z 值| = {z}，极端异常值',
  'anomaly.z_score_outlier.detail_critical':
    '该值偏离 {years} 年均值 {avg} 达 {z} 个标准差（σ={sd}）。若无结构性变化，几乎不可能出现。',
  'anomaly.z_score_outlier.headline_warn': '|z 值| = {z}',
  'anomaly.z_score_outlier.detail_warn': '偏离 {years} 年均值 {z}σ，建议核实。',
  'anomaly.trend_break.headline_rising': '打破连续 3 年上升趋势',
  'anomaly.trend_break.detail_rising':
    '前 3 年持续上升，本期数值（{current}）出现反转。如属实是好消息，值得在报告中说明。',
  'anomaly.trend_break.headline_falling': '打破连续 3 年下降趋势',
  'anomaly.trend_break.detail_falling': '前 3 年持续下降，本期数值（{current}）转为上升，通常需要说明原因。',
  'anomaly.peer_deviation.headline_higher': '高于同类基地（z={z}）',
  'anomaly.peer_deviation.headline_lower': '低于同类基地（z={z}）',
  'anomaly.peer_deviation.detail':
    '该值偏离同类基地均值（{avg}）{absz}σ，可能是真实的运营差异，也可能是报告边界不一致。',
  'anomaly.label.yoy_spike': '同比突变',
  'anomaly.label.magnitude_jump': '数量级跳变',
  'anomaly.label.z_score_outlier': '统计异常值',
  'anomaly.label.trend_break': '趋势反转',
  'anomaly.label.unit_change': '单位变更',
  'anomaly.label.missing_evidence': '缺少佐证',
  'anomaly.label.late_submission': '逾期提交',
  'anomaly.label.narrative_gap': '定性披露缺失',
  'anomaly.label.peer_deviation': '同类偏离',

  'calendar.cn_exchange_report.title': '{fy} 年度可持续发展报告随年报披露（沪深北交易所）',
  'calendar.cn_exchange_report.detail':
    '交易所《上市公司自律监管指引——可持续发展报告（试行）》：与 {fy} 年年度报告同时披露，最迟不晚于 {due_year} 年 4 月 30 日。',
  'calendar.hkex_esg.title': '港交所 ESG 报告与 {fy} 年年度报告同步刊发',
  'calendar.hkex_esg.detail':
    '附录 C2：ESG 报告（含 D 部分气候相关披露）须与年报同时刊发；主板发行人须于财政年度结束后四个月内刊发年报。',
  'calendar.cn_ets.title': '全国碳排放权交易市场：年度排放报告、核查与配额清缴',
  'calendar.cn_ets.detail': '重点排放单位报送年度排放报告，完成第三方核查，并完成履约年度的配额清缴。',
  'calendar.cn_ets.note': '以生态环境部年度通知为准',
  'calendar.cn_env_disclosure.title': '{fy} 年度企业环境信息依法披露报告',
  'calendar.cn_env_disclosure.detail':
    '纳入生态环境部《企业环境信息依法披露管理办法》范围的企业，在省级披露系统中披露上一年度的环境信息依法披露报告。',
  'calendar.cn_env_disclosure.note':
    '依据生态环境部令第 24 号，每年 3 月 15 日前披露（该办法已于 2026 年 9 月修正，请以现行文本及省级通知为准）',
  'calendar.cn_csds.title': '财政部《企业可持续披露准则——气候（试行）》自愿采用',
  'calendar.cn_csds.detail':
    '财政部气候准则现阶段自愿适用；可将现有交易所及 IFRS S2 披露内容进行映射，为后续强制实施做好准备。',
  'calendar.cn_csds.note': '自愿采用，暂无固定日期',
  'calendar.csrd.title': '{fy} 年度管理层报告中的 CSRD 可持续发展声明',
  'calendar.csrd.detail':
    '按 ESRS 编制并经有限鉴证的可持续发展声明，随年度财务报告发布。上市发行人须在年度结束后四个月内发布（《透明度指令》）；各批次适用时间以 2025 年“暂停时钟”修订为准。',
  'calendar.issb.title': '与 {fy} 年度财务报表同时发布 IFRS S1 / S2 披露',
  'calendar.issb.detail':
    'IFRS S1 要求可持续相关财务信息披露与相关财务报表同时报告；生效日期取决于各司法管辖区的采纳安排。',
  'calendar.issb.note': '与财务报表同时发布',
  'calendar.cdp.title': 'CDP 年度披露周期',
  'calendar.cdp.detail': '在 CDP 年度披露窗口期内完成问卷填报。',
  'calendar.cdp.note': '以 CDP 年度时间表为准',
  'calendar.tcfd.title': '在 {fy} 年年度报告中进行 TCFD 气候披露',
  'calendar.tcfd.detail': 'TCFD 建议现由 ISSB 接续监督；如所在司法管辖区或上市地要求，请在年报中披露。',
  'calendar.tcfd.note': '随年报披露',
}

const th: Partial<Dict> = {
  'common.tbd': 'ยังไม่กำหนด',
  'email.cta': 'เปิด Nexus',
  'email.footer': 'Nexus — แพลตฟอร์มข้อมูลความยั่งยืน · โดย Aeiforo',
  'im.link_label': 'ดูใน Nexus',
  'notify.assignment_created.subject': 'งานใหม่ · {code}',
  'notify.assignment_created.body': '{item} — กำหนดส่ง {due}',
  'notify.assignment_bulk_created.subject': 'คุณได้รับมอบหมาย {count} รายการ {framework}',
  'notify.assignment_bulk_created.subject_one': 'คุณได้รับมอบหมาย {count} รายการ {framework}',
  'notify.assignment_bulk_created.body': 'คุณได้รับมอบหมาย {count} รายการเปิดเผยข้อมูล เปิด "งานของฉัน" เพื่อเริ่มกรอกข้อมูล',
  'notify.assignment_bulk_created.body_due':
    'คุณได้รับมอบหมาย {count} รายการเปิดเผยข้อมูล กำหนดส่ง {due} เปิด "งานของฉัน" เพื่อเริ่มกรอกข้อมูล',
  'notify.comment.subject': '{actor} แสดงความคิดเห็นใน {code}',
  'notify.mention.subject': '{actor} กล่าวถึงคุณใน {code}',
  'notify.review_request.subject': '{actor} ขอให้ตรวจทาน {code}',
  'notify.status.review_requested.subject': 'รอการตรวจทาน · {ref}',
  'notify.status.review_requested.body': '{assignee} ส่งข้อมูลเพื่อรอการตรวจทาน',
  'notify.status.approval_requested.subject': 'รอการอนุมัติ · {ref}',
  'notify.status.approval_requested.body': 'หัวหน้าบริษัทย่อยส่งตัวเลขนี้ต่อเพื่อรอการอนุมัติระดับกลุ่ม',
  'notify.status.approved.subject': 'อนุมัติแล้ว · {ref}',
  'notify.status.approved.body': 'ข้อมูลที่คุณส่งได้รับการอนุมัติจากเจ้าหน้าที่ด้านความยั่งยืนแล้ว',
  'notify.status.rejected.subject': 'ส่งกลับ · {ref}',
  'notify.status.rejected.body_default': 'โปรดตรวจสอบและส่งใหม่',
  'notify.workflow.review_requested.subject': 'รอการตรวจทาน',
  'notify.workflow.review_requested.body': 'มีรายการที่รอให้คุณตรวจทาน',
  'notify.workflow.approval_requested.subject': 'รอการอนุมัติ',
  'notify.workflow.approval_requested.body': 'มีรายการที่ตรวจทานแล้วและพร้อมรอการอนุมัติ',
  'notify.workflow.rejected.subject': 'ส่งกลับ',
  'notify.workflow.approved.subject': 'อนุมัติแล้ว',
  'notify.workflow.approved.body': 'ข้อมูลที่คุณส่งได้รับการอนุมัติแล้ว',
  'email.password_reset.subject': 'รีเซ็ตรหัสผ่าน Nexus ของคุณ',
  'email.password_reset.heading': 'รีเซ็ตรหัสผ่าน',
  'email.password_reset.greeting': 'สวัสดีคุณ {name}',
  'email.password_reset.cta': 'รีเซ็ตรหัสผ่าน',
  'ai.disabled': 'องค์กรนี้ปิดใช้งานฟีเจอร์ AI ผู้ดูแลระบบสามารถเปิดได้ในการตั้งค่า',
  'ai.label': 'เนื้อหานี้สร้างโดย AI — โปรดตรวจทานก่อนใช้งาน',
}

export const MESSAGES: { en: Dict; zh: Dict; th: Partial<Dict> } = { en, zh, th }

export type MessageParams = Record<string, string | number | null | undefined>

function interpolate(template: string, params: MessageParams | undefined): string {
  if (!params) return template
  return template.replace(/\{(\w+)\}/g, (m, name: string) => {
    const v = params[name]
    return v == null ? m : String(v)
  })
}

function lookup(locale: Locale, key: string): string | undefined {
  const d = MESSAGES[locale] as Record<string, string | undefined>
  return d[key] ?? (MESSAGES.en as Record<string, string | undefined>)[key]
}

/** True when `key` exists in the English source dictionary. */
export function hasMessage(key: string): key is MessageKey {
  return Object.prototype.hasOwnProperty.call(MESSAGES.en, key)
}

/**
 * Translate `key` for `locale`, falling back to English and finally to the
 * key itself. `params.count === 1` selects the `<key>_one` variant if present.
 */
export function t(locale: Locale, key: MessageKey | string, params?: MessageParams): string {
  let template: string | undefined
  if (params && params.count === 1) template = lookup(locale, `${key}_one`)
  if (template === undefined) template = lookup(locale, key)
  if (template === undefined) return key
  return interpolate(template, params)
}

// ─────────────────────────────────────────────────────────────────────────
// Legacy phrase translation — callers that still pass fixed English strings
// (api/workflow/index.ts) get localised without code changes there.
// ─────────────────────────────────────────────────────────────────────────

const LEGACY_PHRASES: Record<string, MessageKey> = {
  'Review requested': 'notify.workflow.review_requested.subject',
  'A submission is waiting on you.': 'notify.workflow.review_requested.body',
  'Approval needed': 'notify.workflow.approval_requested.subject',
  'A reviewed submission is ready for approval.': 'notify.workflow.approval_requested.body',
  'Sent back': 'notify.workflow.rejected.subject',
  'Please review and resubmit.': 'notify.status.rejected.body_default',
  Approved: 'notify.workflow.approved.subject',
  'Your submission was approved.': 'notify.workflow.approved.body',
}

/** Translate an exact known English phrase; anything else is returned unchanged. */
export function translateLegacyPhrase(text: string, locale: Locale): string {
  if (locale === 'en') return text
  const key = LEGACY_PHRASES[text]
  return key ? t(locale, key) : text
}

// ─────────────────────────────────────────────────────────────────────────
// AI prompt helpers
// ─────────────────────────────────────────────────────────────────────────

/**
 * Instruction appended to every AI system prompt so the model answers in the
 * user's language. Written in English (the prompts are English) with the
 * target-language name spelled natively.
 */
export function languageInstruction(locale: Locale): string {
  switch (locale) {
    case 'zh':
      return 'LANGUAGE: Write every free-text field of your answer in Simplified Chinese (简体中文). Use the terminology of Chinese regulators and of the cited framework (e.g. 上交所/深交所/北交所《可持续发展报告（试行）》指引, 财政部《企业可持续披露准则》, 港交所附录C2, 生态环境部). Keep numbers, units, identifiers, JSON keys and framework codes exactly as given.'
    case 'th':
      return 'LANGUAGE: Write every free-text field of your answer in Thai (ภาษาไทย). Keep numbers, units, identifiers, JSON keys and framework codes exactly as given.'
    default:
      return 'LANGUAGE: Write every free-text field of your answer in English. Keep numbers, units, identifiers, JSON keys and framework codes exactly as given.'
  }
}
