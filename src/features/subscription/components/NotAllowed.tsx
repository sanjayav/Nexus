import { useTranslation } from 'react-i18next'
import { ShieldCheck } from 'lucide-react'
import { useMembers } from '../../../lib/queries'

/**
 * For members who are not organisation administrators: who can request the
 * full platform, by name when the member list is readable.
 */
export default function NotAllowed() {
  const { t } = useTranslation()
  const members = useMembers()
  const admins = [
    ...new Set((members.data ?? []).filter((m) => m.role === 'platform_admin').map((m) => m.name || m.email)),
  ]
  return (
    <div
      className="surface-muted flex items-start gap-3 rounded-[var(--radius-xl)] p-5"
      data-testid="request-not-allowed"
    >
      <ShieldCheck className="mt-0.5 h-5 w-5 flex-shrink-0 text-[var(--text-tertiary)]" aria-hidden />
      <div className="min-w-0">
        <p className="type-h3 text-[var(--text-primary)]">{t('subscription.notAllowed.title')}</p>
        <p className="mt-1 max-w-[65ch] text-small text-[var(--text-secondary)]">
          {admins.length > 0
            ? t('subscription.notAllowed.askNamed', {
                names: admins.slice(0, 3).join(t('subscription.notAllowed.separator')),
                count: admins.length,
              })
            : t('subscription.notAllowed.ask')}
        </p>
      </div>
    </div>
  )
}
