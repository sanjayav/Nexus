import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Copy, RotateCw, Ban, Mail } from 'lucide-react'
import { Button, EmptyState, StatusPill, notify, useConfirm } from '../ui'
import { type Invitation, invitations as invitationsApi, type InvitationStatus } from '../lib/api/tenancy'
import { useFmt } from '../lib/fmt'
import { systemRole } from '../../shared/access'

const TONE: Record<InvitationStatus, 'info' | 'success' | 'warning' | 'neutral'> = {
  pending: 'info',
  accepted: 'success',
  expired: 'warning',
  revoked: 'neutral',
}

/**
 * The invitation ledger: who was invited, as what, for which unit, and where
 * each invitation stands. Resend issues a new link (the old one stops
 * working); revoke ends a pending or expired invitation.
 */
export default function InvitationList({ invitations, onChange }: { invitations: Invitation[]; onChange: () => void }) {
  const { t, i18n } = useTranslation()
  const zh = !!i18n.language?.startsWith('zh')
  const f = useFmt()
  const confirm = useConfirm()
  const [busy, setBusy] = useState<string | null>(null)
  const [fresh, setFresh] = useState<Record<string, string>>({})

  async function resend(inv: Invitation) {
    setBusy(inv.id)
    try {
      const r = await invitationsApi.resend(inv.id)
      setFresh((x) => ({ ...x, [inv.id]: r.inviteUrl }))
      notify.success(r.delivered ? t('invite.list.resent') : t('invite.list.resentCopy'))
      onChange()
    } catch {
      notify.error(t('invite.errors.generic'))
    } finally {
      setBusy(null)
    }
  }
  async function revoke(inv: Invitation) {
    const ok = await confirm({
      title: t('invite.list.revokeConfirm', { email: inv.email }),
      description: t('invite.list.revokeBody'),
      confirmLabel: t('invite.list.revoke'),
      tone: 'destructive',
    })
    if (!ok) return
    setBusy(inv.id)
    try {
      await invitationsApi.revoke(inv.id)
      onChange()
    } catch {
      notify.error(t('invite.errors.generic'))
    } finally {
      setBusy(null)
    }
  }
  async function copy(url: string) {
    try {
      await navigator.clipboard.writeText(url)
      notify.success(t('invite.copied'))
    } catch {
      notify.error(t('invite.copyFailed'))
    }
  }

  if (invitations.length === 0) {
    return (
      <EmptyState title={t('invite.list.emptyTitle')} body={t('invite.list.emptyBody')} icon={Mail} size="sm" framed />
    )
  }
  return (
    <ul
      className="divide-y divide-[var(--border-subtle)] rounded-[var(--radius-lg)] border border-[var(--border-subtle)]"
      aria-label={t('invite.list.heading')}
    >
      {invitations.map((inv) => {
        const sys = systemRole(inv.roleSlug)
        const role = sys ? (zh ? sys.nameZh : sys.name) : inv.roleName
        const open = inv.status === 'pending' || inv.status === 'expired'
        return (
          <li
            key={inv.id}
            className="flex flex-col gap-2 px-3 py-2.5 sm:flex-row sm:items-center"
            data-invitation={inv.email}
          >
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="truncate text-small font-medium text-[var(--text-primary)]">
                  {inv.name || inv.email}
                </span>
                <StatusPill tone={TONE[inv.status]} size="sm">
                  {t(`invite.status.${inv.status}`)}
                </StatusPill>
              </div>
              <p className="truncate text-caption text-[var(--text-tertiary)]">
                {[
                  inv.name ? inv.email : null,
                  role,
                  inv.entityName ?? t('invite.scopeAll'),
                  inv.status === 'accepted' && inv.acceptedAt
                    ? t('invite.list.acceptedOn', { date: f.date(inv.acceptedAt) })
                    : open
                      ? t(inv.status === 'expired' ? 'invite.list.expiredOn' : 'invite.list.expires', {
                          date: f.date(inv.expiresAt),
                        })
                      : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              {fresh[inv.id] && (
                <div className="mt-1.5 flex items-center gap-2">
                  <input
                    readOnly
                    value={fresh[inv.id]}
                    aria-label={t('invite.linkFor', { email: inv.email })}
                    className="h-8 min-w-0 flex-1 rounded-md border border-[var(--border-default)] bg-[var(--bg-secondary)] px-2 font-mono text-caption"
                    onFocus={(e) => e.currentTarget.select()}
                  />
                  <Button
                    size="xs"
                    variant="secondary"
                    onClick={() => void copy(fresh[inv.id])}
                    icon={<Copy className="h-3 w-3" aria-hidden />}
                  >
                    {t('invite.copyLink')}
                  </Button>
                </div>
              )}
            </div>
            {open && (
              <div className="flex gap-1.5">
                <Button
                  size="sm"
                  variant="secondary"
                  loading={busy === inv.id}
                  onClick={() => void resend(inv)}
                  icon={<RotateCw className="h-3.5 w-3.5" aria-hidden />}
                >
                  {t('invite.list.resend')}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy === inv.id}
                  onClick={() => void revoke(inv)}
                  icon={<Ban className="h-3.5 w-3.5" aria-hidden />}
                >
                  {t('invite.list.revoke')}
                </Button>
              </div>
            )}
          </li>
        )
      })}
    </ul>
  )
}
