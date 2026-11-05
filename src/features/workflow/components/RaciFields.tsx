import { useId, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { SYSTEM_ROLES, type SystemRoleSlug } from '../../../../shared/access/roles'
import type { OrgMember } from '../../../lib/orgStore'

export interface RaciValue {
  reviewerId: string | null
  approverId: string | null
  department: string
}

/** Members (with a login) whose system role carries `perm` — the server re-checks. */
function holders(members: OrgMember[], perm: string, exclude: Array<string | null | undefined>): OrgMember[] {
  const seen = new Set<string>()
  return members.filter(m => {
    if (!m.userId || exclude.includes(m.userId) || seen.has(m.userId)) return false
    const role = SYSTEM_ROLES[m.role as SystemRoleSlug]
    const ok = !!role && (role.permissions as readonly string[]).includes(perm)
    if (ok) seen.add(m.userId)
    return ok
  })
}

/**
 * Named reviewer, named approver and 归口部门 for an assignment. Leaving a
 * person empty means "anyone whose entity scope covers the item". The
 * contributor can never be the reviewer or approver, and the two differ
 * (four-eyes) — enforced again by the server.
 */
export default function RaciFields({
  members, assigneeUserId, value, onChange, departments = [], fieldCls, labelCls,
}: {
  members: OrgMember[]
  assigneeUserId: string | null
  value: RaciValue
  onChange: (next: RaciValue) => void
  departments?: string[]
  fieldCls: string
  labelCls: string
}) {
  const { t } = useTranslation()
  const id = useId()
  const reviewers = useMemo(() => [
    ...holders(members, 'workflow.review', [assigneeUserId, value.approverId]),
    ...holders(members, 'workflow.approve', [assigneeUserId, value.approverId]),
  ].filter((m, i, all) => all.findIndex(x => x.userId === m.userId) === i), [members, assigneeUserId, value.approverId])
  const approvers = useMemo(() => holders(members, 'workflow.approve', [assigneeUserId, value.reviewerId]), [members, assigneeUserId, value.reviewerId])

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="block">
        <span className={labelCls}>{t('assignments.raci.reviewer')}</span>
        <select value={value.reviewerId ?? ''} onChange={e => onChange({ ...value, reviewerId: e.target.value || null })} className={fieldCls}>
          <option value="">{t('assignments.raci.anyoneInScope')}</option>
          {reviewers.map(m => <option key={m.userId!} value={m.userId!}>{m.name}</option>)}
        </select>
      </label>
      <label className="block">
        <span className={labelCls}>{t('assignments.raci.approver')}</span>
        <select value={value.approverId ?? ''} onChange={e => onChange({ ...value, approverId: e.target.value || null })} className={fieldCls}>
          <option value="">{t('assignments.raci.anyoneInScope')}</option>
          {approvers.map(m => <option key={m.userId!} value={m.userId!}>{m.name}</option>)}
        </select>
      </label>
      <label className="block sm:col-span-2">
        <span className={labelCls}>{t('assignments.raci.department')}</span>
        <input
          type="text"
          list={`${id}-depts`}
          maxLength={120}
          value={value.department}
          onChange={e => onChange({ ...value, department: e.target.value })}
          placeholder={t('assignments.raci.departmentPlaceholder')}
          className={fieldCls}
        />
        <datalist id={`${id}-depts`}>
          {departments.map(d => <option key={d} value={d} />)}
        </datalist>
        <span className="mt-1 block text-caption text-[var(--text-tertiary)]">{t('assignments.raci.hint')}</span>
      </label>
    </div>
  )
}
