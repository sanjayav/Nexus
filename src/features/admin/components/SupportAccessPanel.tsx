import { useTranslation } from 'react-i18next'
import { LifeBuoy } from 'lucide-react'
import { Button, EmptyState, Section, StateBoundary, StatusPill, SkeletonLines, notify } from '../../../ui'
import type { SupportGrant } from '../../../lib/api/tenancy'
import { useFmt } from '../../../lib/fmt'
import { useDecideSupport, useSupportGrants } from '../users/queries'

const TONE: Record<SupportGrant['status'], 'info' | 'success' | 'neutral' | 'warning'> = {
  pending: 'info',
  approved: 'success',
  denied: 'neutral',
  revoked: 'neutral',
}

/**
 * Nexus support access, tenant side: a Nexus operator asks for time-boxed,
 * read-only access to this organisation's configuration (never ESG data);
 * an admin approves, denies or ends it. Every operator view is logged in the
 * activity history.
 */
export default function SupportAccessPanel() {
  const { t } = useTranslation()
  const f = useFmt()
  const q = useSupportGrants()
  const decide = useDecideSupport()

  async function run(g: SupportGrant, action: 'approve' | 'deny' | 'revoke') {
    try {
      await decide.mutateAsync({ id: g.id, action })
      notify.success(t(`usersRoles.support.done.${action}`))
    } catch {
      notify.error(t('usersRoles.support.failed'))
    }
  }
  const busy = (g: SupportGrant) => decide.isPending && decide.variables.id === g.id

  return (
    <Section id="support" title={t('usersRoles.support.heading')} description={t('usersRoles.support.intro')}>
      <StateBoundary
        loading={q.isPending}
        error={q.error}
        onRetry={() => void q.refetch()}
        skeleton={<SkeletonLines lines={2} />}
      >
        {() =>
          q.data?.length === 0 ? (
            <EmptyState icon={LifeBuoy} title={t('usersRoles.support.empty')} size="sm" framed />
          ) : (
            <ul className="surface-paper divide-y divide-[var(--border-subtle)]">
              {(q.data ?? []).map((g) => (
                <li key={g.id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-small font-medium text-[var(--text-primary)]">{g.operator_email}</span>
                      <StatusPill size="sm" tone={g.active ? 'success' : TONE[g.status]}>
                        {g.active ? t('usersRoles.support.active') : t(`usersRoles.support.status.${g.status}`)}
                      </StatusPill>
                    </div>
                    <p className="text-caption text-[var(--text-secondary)]">{g.reason}</p>
                    <p className="text-caption text-[var(--text-tertiary)]">
                      {g.active && g.expires_at
                        ? t('usersRoles.support.until', { time: f.dateTime(g.expires_at) })
                        : t('usersRoles.support.requested', {
                            time: f.dateTime(g.requested_at),
                            minutes: g.duration_minutes,
                          })}
                    </p>
                  </div>
                  <div className="flex gap-1.5">
                    {g.status === 'pending' && (
                      <>
                        <Button size="sm" loading={busy(g)} onClick={() => void run(g, 'approve')}>
                          {t('usersRoles.support.approve')}
                        </Button>
                        <Button size="sm" variant="ghost" disabled={busy(g)} onClick={() => void run(g, 'deny')}>
                          {t('usersRoles.support.deny')}
                        </Button>
                      </>
                    )}
                    {g.active && (
                      <Button size="sm" variant="secondary" loading={busy(g)} onClick={() => void run(g, 'revoke')}>
                        {t('usersRoles.support.revoke')}
                      </Button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )
        }
      </StateBoundary>
    </Section>
  )
}
