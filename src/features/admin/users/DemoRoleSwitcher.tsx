import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Info, Loader2, LogIn } from 'lucide-react'
import { Section, notify } from '../../../ui'
import { useAuth } from '../../../lib/session'
import { errorMessage } from '../../../lib/http/client'
import { ROLE_CATALOG, type PlatformRole } from '../../../lib/rbac'
import { DEMO_PASSWORD } from './demoPassword'

/** The seeded demo accounts, one per canonical role. */
const ROLE_LOGIN: Record<PlatformRole, string> = {
  platform_admin: 'admin@aeiforo.com',
  group_sustainability_officer: 'so@aeiforo.com',
  subsidiary_lead: 'tl@aeiforo.com',
  plant_manager: 'fm@aeiforo.com',
  data_contributor: 'maya@aeiforo.com',
  narrative_owner: 'narrator@aeiforo.com',
  auditor: 'aud@aeiforo.com',
}

export default function DemoRoleSwitcher() {
  const { login } = useAuth()
  const navigate = useNavigate()
  const { t } = useTranslation()
  const [busy, setBusy] = useState<PlatformRole | null>(null)

  async function switchTo(role: PlatformRole) {
    setBusy(role)
    try {
      const ok = await login(ROLE_LOGIN[role], DEMO_PASSWORD)
      if (!ok) {
        notify.error(t('usersRoles.toast.signInFailed', { email: ROLE_LOGIN[role] }))
        return
      }
      void navigate(ROLE_CATALOG[role].homeRoute, { replace: true })
    } catch (e) {
      notify.error(t('usersRoles.toast.failed', { message: errorMessage(e) }))
    } finally {
      setBusy(null)
    }
  }

  return (
    <Section title={t('usersRoles.switcher.heading')} description={t('usersRoles.switcher.intro')}>
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7">
        {(Object.keys(ROLE_LOGIN) as PlatformRole[]).map((role) => (
          <li key={role}>
            <button
              type="button"
              onClick={() => void switchTo(role)}
              disabled={busy !== null}
              className="group flex h-full w-full flex-col items-start gap-1 rounded-[var(--radius-lg)] border border-[var(--border-default)] p-3 text-left transition-[border-color,box-shadow] hover:border-[var(--border-strong)] hover:shadow-[var(--shadow-raised)] disabled:cursor-wait disabled:opacity-50"
            >
              <span className="flex w-full items-center justify-between gap-2 text-small font-medium text-[var(--text-primary)]">
                <span className="line-clamp-2">
                  {t(`usersRoles.platformRoles.${role}`, { defaultValue: ROLE_CATALOG[role].name })}
                </span>
                {busy === role ? (
                  <Loader2 className="h-3.5 w-3.5 flex-shrink-0 animate-spin text-[var(--color-brand)]" aria-hidden />
                ) : (
                  <LogIn
                    className="h-3.5 w-3.5 flex-shrink-0 text-[var(--text-tertiary)] opacity-0 transition-opacity group-hover:opacity-100"
                    aria-hidden
                  />
                )}
              </span>
              <span className="w-full truncate text-caption text-[var(--text-tertiary)]">{ROLE_LOGIN[role]}</span>
            </button>
          </li>
        ))}
      </ul>
      <p className="mt-2 flex items-start gap-1.5 text-caption text-[var(--text-tertiary)]">
        <Info className="mt-px h-3.5 w-3.5 flex-shrink-0" aria-hidden />
        {t('usersRoles.switcher.footnote')}
      </p>
    </Section>
  )
}
