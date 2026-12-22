/**
 * Daily reminders and escalation (M6) — 催办 without anyone having to chase.
 *
 * Runs once per day (Vercel cron → /api/cron/escalate, or locally
 * `npm run jobs:escalate`). Idempotent per day: a `job_runs` row per
 * (job, day) marks a finished run, and every reminder is unique per
 * (assignment, kind, recipient, day). On top of that a recipient never gets
 * more than one reminder for the same item within 24 hours (manual 催办
 * included).
 *
 * Rules (d = today − due date; open = not_started | in_progress | rejected):
 *   open, d = −7               → due_soon_7     to the assignee
 *   open, d = −1               → due_soon_1     to the assignee
 *   open, d ≥ 1                → overdue        to the assignee (daily)
 *   open, d ≥ 3                → escalated_reviewer  once per due date, to the named reviewer
 *                                (or the in-scope reviewers)
 *   open, d ≥ 7                → escalated_owner     once per due date, to the report owners
 *   submitted ≥ 3 days         → review_pending   to the reviewer (daily)
 *   reviewed  ≥ 3 days         → approval_pending to the approver (daily)
 * Periods that are locked, published or archived are skipped.
 */
import type { Sql } from '../platform/db.js'
import { notify } from '../notify/notify.js'
import { currentHolders, stepRecipients, loadAssignmentRow } from './collection.js'

export const ESCALATION_JOB = 'collection.escalate'
export const REVIEWER_ESCALATION_DAYS = 3
export const OWNER_ESCALATION_DAYS = 7
export const PENDING_DECISION_DAYS = 3

export type ReminderKind =
  | 'due_soon_7'
  | 'due_soon_1'
  | 'overdue'
  | 'review_pending'
  | 'approval_pending'
  | 'escalated_reviewer'
  | 'escalated_owner'

export interface EscalationStats {
  day: string
  skipped: boolean
  candidates: number
  sent: Record<ReminderKind, number>
  suppressed: number
}

interface Candidate {
  id: string
  org_id: string
  status: string
  due_date: string | null
  days_overdue: number | null
  days_waiting: number | null
  gri_code: string
  line_item: string
  line_item_zh: string | null
  entity_id: string | null
}

/** Calendar day in `tz` (IANA, default NEXUS_JOBS_TZ or UTC) as YYYY-MM-DD. */
export function jobDay(now = new Date(), tz = process.env.NEXUS_JOBS_TZ || 'UTC'): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now)
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00'
  return `${get('year')}-${get('month')}-${get('day')}`
}

/** Pure: which reminder kinds apply to a candidate today. */
export function remindersFor(c: Pick<Candidate, 'status' | 'days_overdue' | 'days_waiting'>): ReminderKind[] {
  const out: ReminderKind[] = []
  const open = c.status === 'not_started' || c.status === 'in_progress' || c.status === 'rejected'
  const d = c.days_overdue
  if (open && d !== null) {
    if (d === -7) out.push('due_soon_7')
    if (d === -1) out.push('due_soon_1')
    if (d >= 1) out.push('overdue')
    if (d >= REVIEWER_ESCALATION_DAYS) out.push('escalated_reviewer')
    if (d >= OWNER_ESCALATION_DAYS) out.push('escalated_owner')
  }
  if (c.status === 'submitted' && (c.days_waiting ?? 0) >= PENDING_DECISION_DAYS) out.push('review_pending')
  if (c.status === 'reviewed' && (c.days_waiting ?? 0) >= PENDING_DECISION_DAYS) out.push('approval_pending')
  return out
}

/** Escalations fire once per due date; the other kinds at most daily. */
const ONCE_PER_DUE: ReadonlySet<ReminderKind> = new Set(['escalated_reviewer', 'escalated_owner'])

const ROUTE: Record<ReminderKind, string> = {
  due_soon_7: '/my-tasks',
  due_soon_1: '/my-tasks',
  overdue: '/my-tasks',
  review_pending: '/workflow/review',
  approval_pending: '/workflow/approval',
  escalated_reviewer: '/workflow/review',
  escalated_owner: '/admin/assignments',
}

async function reportOwners(sql: Sql, orgId: string) {
  // Report owners / group sustainability office first; tenant admins only when nobody else holds reports.publish.
  const rows = (await sql`
    SELECT DISTINCT u.id, u.email, u.name,
           bool_or(r.slug = 'platform_admin') OVER (PARTITION BY u.id) AS is_admin
      FROM users u
      JOIN user_roles ur ON ur.user_id = u.id
      JOIN roles r ON r.id = ur.role_id AND r.org_id = u.org_id
      JOIN role_permissions rp ON rp.role_id = r.id
      JOIN permissions p ON p.id = rp.permission_id AND p.resource = 'reports' AND p.action = 'publish'
     WHERE u.org_id = ${orgId} AND u.is_active = true
  `) as Array<{ id: string; email: string; name: string; is_admin: boolean }>
  const owners = rows.filter((r) => !r.is_admin)
  return owners.length ? owners : rows
}

export async function runEscalation(
  sql: Sql,
  opts: { day?: string; force?: boolean; log?: (m: string) => void } = {},
): Promise<EscalationStats> {
  const day = opts.day ?? jobDay()
  const log = opts.log ?? (() => {})
  const sent = {
    due_soon_7: 0,
    due_soon_1: 0,
    overdue: 0,
    review_pending: 0,
    approval_pending: 0,
    escalated_reviewer: 0,
    escalated_owner: 0,
  }
  const stats: EscalationStats = { day, skipped: false, candidates: 0, sent, suppressed: 0 }

  const claim = (await sql`
    INSERT INTO job_runs (job, run_on) VALUES (${ESCALATION_JOB}, ${day}::date)
    ON CONFLICT (job, run_on) DO UPDATE SET started_at = CASE WHEN job_runs.finished_at IS NULL OR ${!!opts.force}::boolean THEN now() ELSE job_runs.started_at END
    RETURNING finished_at
  `) as Array<{ finished_at: string | null }>
  if (claim[0]?.finished_at && !opts.force) {
    log(`already ran for ${day} — nothing to do`)
    return { ...stats, skipped: true }
  }

  const candidates = (await sql`
    SELECT qa.id, qa.org_id, qa.status, qa.due_date::text AS due_date,
           CASE WHEN qa.due_date IS NULL THEN NULL ELSE (${day}::date - qa.due_date) END AS days_overdue,
           CASE qa.status
             WHEN 'submitted' THEN (${day}::date - COALESCE(qa.submitted_at, qa.last_updated)::date)
             WHEN 'reviewed'  THEN (${day}::date - COALESCE(qa.reviewed_at, qa.last_updated)::date)
           END AS days_waiting,
           qa.gri_code, qa.line_item,
           (SELECT to_jsonb(qi) ->> 'line_item_zh' FROM questionnaire_item qi WHERE qi.id = qa.questionnaire_item_id) AS line_item_zh,
           qa.entity_id
      FROM question_assignments qa
      LEFT JOIN reporting_periods rp ON rp.id = qa.period_id AND rp.org_id = qa.org_id
      JOIN organisations o ON o.id = qa.org_id
     WHERE qa.status <> 'approved'
       AND (rp.status IS NULL OR rp.status IN ('setup', 'active'))
       AND (
         (qa.status IN ('not_started', 'in_progress', 'rejected') AND qa.due_date IS NOT NULL
            AND ((${day}::date - qa.due_date) IN (-7, -1) OR (${day}::date - qa.due_date) >= 1))
         OR qa.status IN ('submitted', 'reviewed')
       )
     ORDER BY qa.org_id, qa.due_date NULLS LAST
  `) as Array<Candidate>
  stats.candidates = candidates.length

  const ownersByOrg = new Map<string, Awaited<ReturnType<typeof reportOwners>>>()

  for (const c of candidates) {
    const kinds = remindersFor({
      status: c.status,
      days_overdue: c.days_overdue === null ? null : Number(c.days_overdue),
      days_waiting: c.days_waiting === null ? null : Number(c.days_waiting),
    })
    if (kinds.length === 0) continue
    const row = await loadAssignmentRow(sql, c.org_id, c.id)
    if (!row) continue
    for (const kind of kinds) {
      let to: Array<{ id: string | null; email: string; name?: string | null }>
      if (kind === 'due_soon_7' || kind === 'due_soon_1' || kind === 'overdue') {
        to = [{ id: row.assignee_user_id, email: row.assignee_email }]
      } else if (kind === 'review_pending' || kind === 'approval_pending') {
        to = await currentHolders(sql, c.org_id, row)
      } else if (kind === 'escalated_reviewer') {
        to = row.reviewer_user_id
          ? ((await sql`SELECT id, email, name FROM users WHERE id = ${row.reviewer_user_id} AND is_active = true`) as Array<{
              id: string
              email: string
              name: string
            }>)
          : await stepRecipients(sql, c.org_id, row.entity_id, 'workflow.review', [row.assignee_user_id])
      } else {
        if (!ownersByOrg.has(c.org_id)) ownersByOrg.set(c.org_id, await reportOwners(sql, c.org_id))
        to = ownersByOrg.get(c.org_id)!
      }
      for (const r of to) {
        if (!r.email) continue
        const email = r.email.toLowerCase()
        const ins = (await sql`
          INSERT INTO assignment_reminders (org_id, assignment_id, kind, recipient_user_id, recipient_email, sent_on, due_date)
          SELECT ${c.org_id}, ${c.id}, ${kind}, ${r.id}::uuid, ${email}, ${day}::date, ${c.due_date}::date
           WHERE NOT EXISTS (
                   SELECT 1 FROM assignment_reminders x
                    WHERE x.assignment_id = ${c.id} AND lower(x.recipient_email) = ${email}
                      AND (x.created_at > now() - interval '24 hours' OR x.sent_on = ${day}::date))
             AND NOT (${ONCE_PER_DUE.has(kind)}::boolean AND EXISTS (
                   SELECT 1 FROM assignment_reminders y
                    WHERE y.assignment_id = ${c.id} AND y.kind = ${kind} AND lower(y.recipient_email) = ${email}
                      AND y.due_date IS NOT DISTINCT FROM ${c.due_date}::date))
          ON CONFLICT (assignment_id, kind, recipient_email, sent_on) DO NOTHING
          RETURNING id
        `) as Array<{ id: string }>
        if (ins.length === 0) {
          stats.suppressed += 1
          continue
        }
        sent[kind] += 1
        await notify({
          orgId: c.org_id,
          userId: r.id,
          toEmail: r.email,
          kind: `reminder_${kind}`,
          subject: `Reminder · ${c.gri_code}`,
          body: c.line_item,
          message: {
            key: `notify.reminder.${kind}`,
            params: {
              code: c.gri_code,
              item: c.line_item,
              due: c.due_date || '$t:common.tbd',
              days: Math.abs(
                Number(kind === 'review_pending' || kind === 'approval_pending' ? c.days_waiting : c.days_overdue) || 0,
              ),
              assignee: String(row.assignee_name),
            },
            paramsByLocale: c.line_item_zh ? { zh: { item: c.line_item_zh } } : undefined,
          },
          route: ROUTE[kind],
          relatedAssignmentId: c.id,
        }).catch((e) => log(`notify failed for ${c.id}: ${e instanceof Error ? e.message : e}`))
      }
    }
  }

  await sql`
    UPDATE job_runs SET finished_at = now(), stats = ${JSON.stringify(stats)}::jsonb
     WHERE job = ${ESCALATION_JOB} AND run_on = ${day}::date
  `
  log(`${day}: ${stats.candidates} candidates, sent ${JSON.stringify(sent)}, suppressed ${stats.suppressed}`)
  return stats
}
