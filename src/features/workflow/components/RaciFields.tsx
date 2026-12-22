import { useId, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { SYSTEM_ROLES } from '../../../../shared/access/roles'
import type { OrgMember } from '../../../lib/api/org'
import { Field, Select, controlClass } from '../../../ui'

export interface RaciValue {
  reviewerId: string | null
  approverId: string | null
  department: string
}

interface Holder {
  userId: string
  name: string
}

/** Members (with a login) whose system role carries `perm` — the server re-checks. */
function holders(members: OrgMember[], perm: string, exclude: Array<string | null | undefined>): Holder[] {
  const seen = new Set<string>()
  const out: Holder[] = []
  for (const m of members) {
    if (!m.userId || exclude.includes(m.userId) || seen.has(m.userId)) continue
    const role = (SYSTEM_ROLES as Partial<Record<string, { permissions: readonly string[] }>>)[m.role]
    if (!role || !role.permissions.includes(perm)) continue
    seen.add(m.userId)
    out.push({ userId: m.userId, name: m.name })
  }
  return out
}

/**
 * Named reviewer, named approver and 归口部门 for an assignment. Leaving a
 * person empty means "anyone whose entity scope covers the item". The
 * contributor can never be the reviewer or approver, and the two differ
 * (four-eyes) — enforced again by the server.
 */
export default function RaciFields({
  members,
  assigneeUserId,
  value,
  onChange,
  departments = [],
  disabled = false,
}: {
  members: OrgMember[]
  assigneeUserId: string | null
  value: RaciValue
  onChange: (next: RaciValue) => void
  departments?: string[]
  disabled?: boolean
}) {
  const { t } = useTranslation()
  const id = useId()
  const reviewers = useMemo(() => {
    const all = [
      ...holders(members, 'workflow.review', [assigneeUserId, value.approverId]),
      ...holders(members, 'workflow.approve', [assigneeUserId, value.approverId]),
    ]
    return all.filter((m, i) => all.findIndex((x) => x.userId === m.userId) === i)
  }, [members, assigneeUserId, value.approverId])
  const approvers = useMemo(
    () => holders(members, 'workflow.approve', [assigneeUserId, value.reviewerId]),
    [members, assigneeUserId, value.reviewerId],
  )
  const anyone = { value: '', label: t('assignments.raci.anyoneInScope') }

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Select
        label={t('assignments.raci.reviewer')}
        value={value.reviewerId ?? ''}
        disabled={disabled}
        onChange={(e) => onChange({ ...value, reviewerId: e.target.value || null })}
        options={[anyone, ...reviewers.map((m) => ({ value: m.userId, label: m.name }))]}
      />
      <Select
        label={t('assignments.raci.approver')}
        value={value.approverId ?? ''}
        disabled={disabled}
        onChange={(e) => onChange({ ...value, approverId: e.target.value || null })}
        options={[anyone, ...approvers.map((m) => ({ value: m.userId, label: m.name }))]}
      />
      <Field label={t('assignments.raci.department')} hint={t('assignments.raci.hint')} className="sm:col-span-2">
        <input
          type="text"
          list={`${id}-depts`}
          maxLength={120}
          disabled={disabled}
          value={value.department}
          onChange={(e) => onChange({ ...value, department: e.target.value })}
          placeholder={t('assignments.raci.departmentPlaceholder')}
          className={controlClass()}
        />
      </Field>
      <datalist id={`${id}-depts`}>
        {departments.map((d) => (
          <option key={d} value={d} />
        ))}
      </datalist>
    </div>
  )
}
