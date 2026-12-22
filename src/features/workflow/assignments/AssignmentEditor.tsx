import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { BellRing, Check, Trash2 } from 'lucide-react'
import type { QuestionAssignment } from '../../../lib/api/assignments'
import type { OrgEntity, OrgMember } from '../../../lib/api/org'
import { errorMessage } from '../../../lib/http/client'
import { itemLabel } from '../../../lib/itemLabel'
import { useFmt } from '../../../lib/fmt'
import { Avatar, Button, Field, SideSheet, StatusPill, controlClass, notify } from '../../../ui'
import RaciFields, { type RaciValue } from '../components/RaciFields'
import { daysLate, isOverdue } from './model'
import { useUpdateRouting, type RoutingPatch } from './queries'

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-9 items-center justify-between gap-4 border-b border-[var(--border-subtle)] py-2 last:border-b-0">
      <dt className="text-small text-[var(--text-tertiary)]">{label}</dt>
      <dd className="min-w-0 text-right text-small text-[var(--text-primary)]">{children}</dd>
    </div>
  )
}

/**
 * One assignment: who holds it and where it stands, then its deadline and
 * review routing (reviewer, approver, 归口部门), which an admin can change
 * while the period is open. Chase and remove sit in the footer.
 */
export default function AssignmentEditor({
  assignment: a,
  entity,
  members,
  departments,
  onClose,
  onChase,
  onRemove,
}: {
  assignment: QuestionAssignment | null
  entity: OrgEntity | undefined
  members: OrgMember[]
  departments: string[]
  onClose: () => void
  onChase: (a: QuestionAssignment) => void
  onRemove: (a: QuestionAssignment) => void
}) {
  const { t, i18n } = useTranslation()
  const f = useFmt()
  const update = useUpdateRouting()
  const [due, setDue] = useState('')
  const [raci, setRaci] = useState<RaciValue>({ reviewerId: null, approverId: null, department: '' })

  const id = a?.id
  useEffect(() => {
    if (!a) return
    setDue(a.due_date ?? '')
    setRaci({
      reviewerId: a.reviewerId ?? null,
      approverId: a.approverId ?? null,
      department: a.owningDepartment ?? '',
    })
    // Reset only when another assignment opens, not on background refetches.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  const patch: RoutingPatch = {}
  if (a) {
    if ((a.due_date ?? '') !== due) patch.due_date = due || null
    if ((a.reviewerId ?? null) !== raci.reviewerId) patch.reviewerId = raci.reviewerId
    if ((a.approverId ?? null) !== raci.approverId) patch.approverId = raci.approverId
    if ((a.owningDepartment ?? '') !== raci.department.trim()) patch.owningDepartment = raci.department.trim() || null
  }
  const dirty = Object.keys(patch).length > 0

  const save = async () => {
    if (!a || !dirty) return
    try {
      await update.mutateAsync({ id: a.id, patch })
      notify.success(t('assignments.editor.saved', { code: a.gri_code }))
      onClose()
    } catch (e) {
      notify.error(t('assignments.editor.saveFailed'), { description: errorMessage(e) })
    }
  }

  const overdue = a ? isOverdue(a) : false
  const assigneeUserId =
    a?.assigneeId ?? members.find((m) => m.email.toLowerCase() === a?.assigneeEmail.toLowerCase())?.userId ?? null

  return (
    <SideSheet
      open={a !== null}
      onClose={onClose}
      busy={update.isPending}
      width={520}
      title={a ? `${a.gri_code} · ${itemLabel(a, i18n.language)}` : ''}
      description={entity?.name}
      footer={
        a && (
          <>
            <Button
              variant="ghost"
              className="sm:mr-auto text-[var(--status-danger)]"
              icon={<Trash2 className="h-4 w-4" />}
              onClick={() => onRemove(a)}
              disabled={update.isPending}
            >
              {t('assignments.removeLabel')}
            </Button>
            {a.status !== 'approved' && (
              <Button
                variant="secondary"
                icon={<BellRing className="h-4 w-4" />}
                onClick={() => onChase(a)}
                disabled={update.isPending}
              >
                {t('assignments.chase.label')}
              </Button>
            )}
            <Button
              onClick={() => void save()}
              disabled={!dirty}
              loading={update.isPending}
              icon={<Check className="h-4 w-4" />}
            >
              {t('assignments.editor.save')}
            </Button>
          </>
        )
      }
    >
      {a && (
        <div className="space-y-8">
          <dl>
            <Fact label={t('assignments.table.assignee')}>
              <span className="inline-flex items-center gap-2">
                <Avatar name={a.assigneeName} size="xs" />
                <span className="truncate">{a.assigneeName}</span>
              </span>
            </Fact>
            <Fact label={t('assignments.table.status')}>
              <StatusPill status={a.status} />
            </Fact>
            <Fact label={t('assignments.table.mode')}>
              {(a.entry_modes.length ? a.entry_modes : ['Manual'])
                .map((m) => t(`assignments.mode.${m}`, { defaultValue: m }))
                .join(' · ')}
            </Fact>
            <Fact label={t('assignments.editor.assignedOn')}>{f.date(a.assigned_at, { style: 'medium' })}</Fact>
            {overdue && (
              <Fact label={t('assignments.stats.overdue')}>
                <span className="text-[var(--status-danger)]">
                  {t('assignments.table.daysLate', { count: daysLate(a) })}
                </span>
              </Fact>
            )}
          </dl>

          <section className="space-y-4">
            <h3 className="type-h3 text-[var(--text-primary)]">{t('assignments.editor.routing')}</h3>
            <Field label={t('assignments.table.due')} hint={t('assignments.editor.dueHint')}>
              <input type="date" value={due} onChange={(e) => setDue(e.target.value)} className={controlClass()} />
            </Field>
            <RaciFields
              members={members}
              assigneeUserId={assigneeUserId}
              value={raci}
              onChange={setRaci}
              departments={departments}
            />
          </section>
        </div>
      )}
    </SideSheet>
  )
}
