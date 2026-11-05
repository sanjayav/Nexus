import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { CheckCircle2, ShieldCheck } from 'lucide-react'
import { notify } from '../../../ui'
import { setupChecklist } from '../../../lib/api'
import { SYSTEM_ROLES, TENANT_ROLE_SLUGS } from '../../../../shared/access'
import StepFrame from '../components/StepFrame'
import type { StepProps } from './types'

/** Order shown to admins: who sets up, who runs the cycle, who signs, who collects, who checks. */
const ROLE_ORDER = [
  'platform_admin', 'report_owner', 'group_sustainability_officer', 'board_signatory', 'subsidiary_lead',
  'plant_manager', 'data_contributor', 'section_author', 'narrative_owner', 'auditor', 'viewer',
] as const

/** Step 4 — 角色与权限: the system roles (server catalogue) and the four-eyes rule. Roles come before invitations. */
export default function RolesStep({ state, index, total, onSaved, onBack, goTo }: StepProps) {
  const { t, i18n } = useTranslation()
  const zh = i18n.language?.startsWith('zh')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const done = state.steps.find(s => s.key === 'roles')?.done
  const roles = ROLE_ORDER.filter(s => (TENANT_ROLE_SLUGS as readonly string[]).includes(s)).map(s => SYSTEM_ROLES[s])

  async function confirm() {
    setSaving(true)
    setError(null)
    try {
      const next = await setupChecklist.confirmRoles()
      notify.success(t('setup.roles.confirmedToast'))
      onSaved(next, true)
    } catch {
      setError(t('setup.errors.save'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <StepFrame
      index={index}
      total={total}
      title={t('setup.steps.roles.title')}
      description={t('setup.steps.roles.description')}
      onBack={onBack}
      error={error}
      primary={{ label: done ? t('setup.actions.next') : t('setup.roles.confirm'), onClick: () => (done ? goTo('invite') : void confirm()), loading: saving, testId: 'setup-confirm-roles' }}
      aside={done ? <span className="inline-flex items-center gap-1 text-caption text-[var(--status-success)]"><CheckCircle2 className="h-3.5 w-3.5" aria-hidden />{t('setup.roles.confirmed')}</span> : null}
    >
      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {roles.map(r => (
          <li key={r.slug} className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] px-3 py-2.5">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-small font-semibold text-[var(--text-primary)]">{zh ? r.nameZh : r.name}</span>
              <span className="text-caption text-[var(--text-tertiary)]">{r.dataScope === 'org' ? t('setup.roles.scopeOrg') : t('setup.roles.scopeEntity')}</span>
            </div>
            <p className="mt-0.5 text-caption text-[var(--text-secondary)]">{t(`setup.roles.desc.${r.slug}`)}</p>
          </li>
        ))}
      </ul>
      <div className="mt-4 flex items-start gap-3 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-4 py-3">
        <ShieldCheck className="mt-0.5 h-4 w-4 flex-shrink-0 text-[var(--color-brand)]" aria-hidden />
        <div>
          <p className="text-small font-medium text-[var(--text-primary)]">{t('setup.roles.fourEyesTitle')}</p>
          <p className="text-caption text-[var(--text-secondary)]">{t('setup.roles.fourEyesBody')}</p>
        </div>
      </div>
      <p className="mt-3 text-caption text-[var(--text-tertiary)]">
        {t('setup.roles.custom')} <Link to="/admin/users" className="font-medium text-[var(--text-link)] hover:underline">{t('setup.roles.customLink')}</Link>
      </p>
    </StepFrame>
  )
}
