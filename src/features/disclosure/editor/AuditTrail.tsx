import { useTranslation } from 'react-i18next'
import { ShieldCheck } from 'lucide-react'
import type { QuestionAssignment } from '../../../lib/api/assignments'
import { useFmt } from '../../../lib/fmt'
import { Skeleton } from '../../../ui'
import { useAssignmentHistory } from '../queries'

/** Workflow events and reminders of one assignment, oldest first, with the current approval hash. */
export default function AuditTrail({ assignment }: { assignment: QuestionAssignment | null }) {
  const { t } = useTranslation()
  const f = useFmt()
  const q = useAssignmentHistory(assignment?.id ?? null, assignment?.status)

  if (!assignment)
    return <p className="text-caption text-[var(--text-tertiary)]">{t('disclosureEditor.rail.noAudit')}</p>
  if (q.isPending)
    return (
      <div className="space-y-2">
        <Skeleton className="h-4 w-3/4" />
        <Skeleton className="h-4 w-2/3" />
      </div>
    )
  if (q.isError)
    return <p className="text-caption text-[var(--text-tertiary)]">{t('disclosureEditor.rail.auditFailed')}</p>

  const history = q.data
  const rows = [
    ...history.events.map((e) => ({
      id: e.id,
      at: e.at,
      who: e.actor_name ?? e.actor_email,
      label:
        e.to && e.from !== e.to
          ? t(`workflowStatus.status.${e.to}`, { defaultValue: e.to })
          : t(`disclosureEditor.rail.event.${e.kind ?? 'edit'}`, { defaultValue: e.kind ?? e.action }),
      note: e.comment,
    })),
    ...history.reminders.map((r) => ({
      id: r.id,
      at: r.at,
      who: r.sender_name,
      label: t('disclosureEditor.rail.event.reminder', { to: r.recipient }),
      note: r.note,
    })),
  ].sort((a, b) => (a.at < b.at ? -1 : 1))
  if (rows.length === 0)
    return <p className="text-caption text-[var(--text-tertiary)]">{t('disclosureEditor.rail.noAudit')}</p>
  const current = history.approvals.find((a) => a.current)

  return (
    <>
      <ol className="relative space-y-3 before:absolute before:bottom-1 before:left-[7px] before:top-1 before:w-px before:bg-[var(--border-subtle)]">
        {rows.map((e) => (
          <li key={e.id} className="relative pl-6 text-caption">
            <ShieldCheck
              className="absolute left-0 top-0.5 h-[15px] w-[15px] bg-[var(--bg-primary)] text-[var(--color-brand)]"
              aria-hidden
            />
            <p className="font-medium text-[var(--text-primary)]">{e.label}</p>
            <p className="text-[var(--text-tertiary)]">
              {e.who ?? t('disclosureEditor.rail.system')} · {f.dateTime(e.at)}
            </p>
            {e.note && <p className="mt-0.5 break-words text-[var(--text-secondary)]">{e.note}</p>}
          </li>
        ))}
      </ol>
      {current && (
        <p className="mt-3 break-all font-mono text-caption text-[var(--text-tertiary)]" title={current.contentHash}>
          {t('disclosureEditor.rail.approvalHash')} {current.contentHash.replace(/^sha256:/, '').slice(0, 16)}…
        </p>
      )}
    </>
  )
}
