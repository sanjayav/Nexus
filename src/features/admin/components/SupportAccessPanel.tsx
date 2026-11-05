import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { LifeBuoy } from 'lucide-react'
import { Button, EmptyState, StateBoundary, StatusPill, SkeletonLines, notify } from '../../../ui'
import { supportAccess, type SupportGrant } from '../../../lib/api'
import { useFmt } from '../../../lib/fmt'

const TONE: Record<SupportGrant['status'], 'info' | 'success' | 'neutral' | 'warning'> = { pending: 'info', approved: 'success', denied: 'neutral', revoked: 'neutral' }

/**
 * Nexus support access, tenant side: a Nexus operator asks for time-boxed,
 * read-only access to this organisation's configuration (never ESG data);
 * an admin approves, denies or ends it. Every operator view is logged in the
 * activity history.
 */
export default function SupportAccessPanel() {
  const { t } = useTranslation()
  const f = useFmt()
  const [rows, setRows] = useState<SupportGrant[] | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const load = useCallback(async () => {
    setError(null)
    try { setRows(await supportAccess.list()) } catch (e) { setError(e) }
  }, [])
  useEffect(() => { void load() }, [load])

  async function decide(g: SupportGrant, action: 'approve' | 'deny' | 'revoke') {
    setBusy(g.id)
    try { await supportAccess.decide(g.id, action); notify.success(t(`usersRoles.support.done.${action}`)); await load() } catch { notify.error(t('usersRoles.support.failed')) } finally { setBusy(null) }
  }

  return (
    <section aria-labelledby="support-heading" id="support">
      <h2 id="support-heading" className="type-h3 text-[var(--text-primary)]">{t('usersRoles.support.heading')}</h2>
      <p className="mb-3 mt-0.5 text-small text-[var(--text-secondary)]">{t('usersRoles.support.intro')}</p>
      <StateBoundary loading={!rows && !error} error={error} onRetry={() => void load()} skeleton={<SkeletonLines lines={2} />}>
        {() => rows && rows.length === 0 ? (
          <EmptyState icon={LifeBuoy} title={t('usersRoles.support.empty')} size="sm" framed />
        ) : (
          <ul className="surface-paper divide-y divide-[var(--border-subtle)]">
            {(rows ?? []).map(g => (
              <li key={g.id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-small font-medium text-[var(--text-primary)]">{g.operator_email}</span>
                    <StatusPill size="sm" tone={g.active ? 'success' : TONE[g.status]}>{g.active ? t('usersRoles.support.active') : t(`usersRoles.support.status.${g.status}`)}</StatusPill>
                  </div>
                  <p className="text-caption text-[var(--text-secondary)]">{g.reason}</p>
                  <p className="text-caption text-[var(--text-tertiary)]">
                    {g.active && g.expires_at ? t('usersRoles.support.until', { time: f.dateTime(g.expires_at) }) : t('usersRoles.support.requested', { time: f.dateTime(g.requested_at), minutes: g.duration_minutes })}
                  </p>
                </div>
                <div className="flex gap-1.5">
                  {g.status === 'pending' && <>
                    <Button size="sm" loading={busy === g.id} onClick={() => void decide(g, 'approve')}>{t('usersRoles.support.approve')}</Button>
                    <Button size="sm" variant="ghost" disabled={busy === g.id} onClick={() => void decide(g, 'deny')}>{t('usersRoles.support.deny')}</Button>
                  </>}
                  {g.active && <Button size="sm" variant="secondary" loading={busy === g.id} onClick={() => void decide(g, 'revoke')}>{t('usersRoles.support.revoke')}</Button>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </StateBoundary>
    </section>
  )
}
