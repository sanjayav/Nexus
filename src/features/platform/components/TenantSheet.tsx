import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, Copy, Eye, RotateCw } from 'lucide-react'
import { Button, Select, SideSheet, SkeletonLines, StateBoundary, StatusPill, notify, useConfirm } from '../../../ui'
import { platform } from '../api'
import { useTenant, useTenantAction } from '../queries'
import TenantTrial from './TenantTrial'
import { useFmt } from '../../../lib/fmt'
import { inputClass } from '../../../ui/tableMotion'
import { regionLabel } from '../labels'

type Snapshot = Awaited<ReturnType<typeof platform.supportSnapshot>>

/**
 * One tenant in the console: overview and setup progress (no ESG data), the
 * first-admin invitation, tenant-approved support access with a read-only
 * configuration view, suspend / reactivate, and the operator trail.
 */
export default function TenantSheet({ tenantId, onClose }: { tenantId: string | null; onClose: () => void }) {
  const { t, i18n } = useTranslation()
  const f = useFmt()
  const confirm = useConfirm()
  const detail = useTenant(tenantId)
  const action = useTenantAction()
  const d = detail.data ?? null
  const [busy, setBusy] = useState<string | null>(null)
  const [link, setLink] = useState<string | null>(null)
  const [reason, setReason] = useState('')
  const [minutes, setMinutes] = useState('60')
  const [suspendReason, setSuspendReason] = useState('')
  const [snap, setSnap] = useState<Snapshot | null>(null)
  const zh = i18n.language.startsWith('zh')

  useEffect(() => {
    setLink(null)
    setSnap(null)
    setReason('')
    setSuspendReason('')
  }, [tenantId])

  const run = async (key: string, fn: () => Promise<unknown>, ok?: string) => {
    setBusy(key)
    try {
      await action.mutateAsync(fn)
      if (ok) notify.success(ok)
    } catch {
      notify.error(t('console.detail.failed'))
    } finally {
      setBusy(null)
    }
  }
  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text)
      notify.success(t('invite.copied'))
    } catch {
      notify.error(t('invite.copyFailed'))
    }
  }
  async function suspend() {
    if (!d) return
    const ok = await confirm({
      title: t('console.detail.suspendConfirm', { name: d.name }),
      description: t('console.detail.suspendBody'),
      confirmLabel: t('console.detail.suspend'),
      tone: 'destructive',
    })
    if (ok) await run('suspend', () => platform.suspend(d.id, suspendReason.trim()), t('console.detail.suspended'))
  }

  const active = d?.supportGrants.find((g) => g.active)
  const pending = d?.supportGrants.find((g) => g.status === 'pending')
  const admin = d?.adminInvitations[0]
  const title = d ? (zh && d.nameZh ? d.nameZh : d.name) : ''

  return (
    <SideSheet
      open={!!tenantId}
      onClose={onClose}
      width={600}
      title={title || t('console.detail.loading')}
      description={d ? `${regionLabel(d.region, i18n.language)} · ${t(`console.plans.${d.plan}`)}` : undefined}
    >
      <StateBoundary
        loading={detail.isPending && Boolean(tenantId)}
        error={detail.error}
        onRetry={() => void detail.refetch()}
        skeleton={<SkeletonLines lines={8} />}
      >
        {() =>
          d && (
            <div className="space-y-7" data-testid="tenant-sheet">
              <section aria-labelledby="t-overview">
                <h3 id="t-overview" className="mb-2 type-h3 text-[var(--text-primary)]">
                  {t('console.detail.overview')}
                </h3>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-small">
                  <dt className="text-[var(--text-tertiary)]">{t('console.detail.status')}</dt>
                  <dd>
                    <StatusPill tone={d.status === 'active' ? 'success' : 'neutral'} size="sm">
                      {t(`console.status.${d.status}`)}
                    </StatusPill>
                  </dd>
                  <dt className="text-[var(--text-tertiary)]">{t('console.detail.market')}</dt>
                  <dd>{t(`console.market.${d.market}`)}</dd>
                  <dt className="text-[var(--text-tertiary)]">{t('console.detail.residency')}</dt>
                  <dd>{regionLabel(d.residency ?? d.region, i18n.language)}</dd>
                  <dt className="text-[var(--text-tertiary)]">{t('console.detail.uscc')}</dt>
                  <dd className="font-mono text-caption">{d.uscc ?? '—'}</dd>
                  <dt className="text-[var(--text-tertiary)]">{t('console.detail.members')}</dt>
                  <dd>
                    {t('console.tenants.membersValue', { count: d.members, pending: d.pendingInvites })}
                    {d.seatLimit ? ` · ${t('console.detail.seats', { count: d.seatLimit })}` : ''}
                  </dd>
                  <dt className="text-[var(--text-tertiary)]">{t('console.detail.created')}</dt>
                  <dd>{f.date(d.provisionedAt ?? d.createdAt)}</dd>
                  <dt className="text-[var(--text-tertiary)]">{t('console.detail.id')}</dt>
                  <dd className="flex items-center gap-1">
                    <code className="truncate text-caption">{d.id}</code>
                    <Button
                      variant="ghost"
                      size="xs"
                      className="w-7 flex-shrink-0 !px-0"
                      onClick={() => void copy(d.id)}
                      aria-label={t('invite.copy')}
                    >
                      <Copy className="h-3 w-3" aria-hidden />
                    </Button>
                  </dd>
                </dl>
                {d.setup && (
                  <div className="mt-3">
                    <p className="text-caption text-[var(--text-tertiary)]">
                      {t('console.detail.setup', { done: d.setup.completed, total: d.setup.total })}
                    </p>
                    <ol className="mt-1.5 flex flex-wrap gap-1.5">
                      {d.setup.steps.map((s) => (
                        <li
                          key={s.key}
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-caption ${s.done ? 'bg-[color-mix(in_srgb,var(--color-brand)_12%,transparent)] text-[var(--text-primary)]' : 'bg-[var(--bg-secondary)] text-[var(--text-tertiary)]'}`}
                        >
                          {s.done && <Check className="h-3 w-3" aria-hidden />}
                          {t(`setup.steps.${s.key}.title`)}
                        </li>
                      ))}
                    </ol>
                  </div>
                )}
              </section>

              <TenantTrial id={d.id} name={title} plan={d.plan} facts={d} />

              {admin && (
                <section aria-labelledby="t-admin">
                  <h3 id="t-admin" className="mb-2 type-h3 text-[var(--text-primary)]">
                    {t('console.detail.adminInvite')}
                  </h3>
                  <div className="flex flex-wrap items-center gap-2 text-small">
                    <span className="text-[var(--text-primary)]">
                      {admin.name ? `${admin.name} · ` : ''}
                      {admin.email}
                    </span>
                    <StatusPill
                      size="sm"
                      tone={admin.status === 'accepted' ? 'success' : admin.status === 'pending' ? 'info' : 'warning'}
                    >
                      {t(`invite.status.${admin.status}`)}
                    </StatusPill>
                    {(admin.status === 'pending' || admin.status === 'expired') && (
                      <Button
                        size="sm"
                        variant="secondary"
                        loading={busy === 'resend'}
                        icon={<RotateCw className="h-3.5 w-3.5" aria-hidden />}
                        onClick={() =>
                          void run(
                            'resend',
                            async () => {
                              const r = await platform.resendAdminInvite(d.id)
                              setLink(r.inviteUrl)
                            },
                            t('invite.list.resentCopy'),
                          )
                        }
                      >
                        {t('console.detail.resend')}
                      </Button>
                    )}
                  </div>
                  {link && (
                    <div className="mt-2 flex gap-2">
                      <input
                        readOnly
                        value={link}
                        aria-label={t('console.provision.inviteLink')}
                        className={`${inputClass} h-9 font-mono text-caption`}
                        onFocus={(e) => e.currentTarget.select()}
                      />
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => void copy(link)}
                        icon={<Copy className="h-3.5 w-3.5" aria-hidden />}
                      >
                        {t('invite.copyLink')}
                      </Button>
                    </div>
                  )}
                </section>
              )}

              <section aria-labelledby="t-support">
                <h3 id="t-support" className="type-h3 text-[var(--text-primary)]">
                  {t('console.support.heading')}
                </h3>
                <p className="mb-2 mt-0.5 text-caption text-[var(--text-secondary)]">{t('console.support.intro')}</p>
                {active ? (
                  <div className="space-y-2">
                    <p className="text-small text-[var(--text-primary)]">
                      {t('console.support.activeUntil', { time: f.dateTime(active.expires_at) })}
                    </p>
                    <Button
                      size="sm"
                      variant="secondary"
                      loading={busy === 'snap'}
                      icon={<Eye className="h-3.5 w-3.5" aria-hidden />}
                      onClick={() =>
                        void (async () => {
                          setBusy('snap')
                          try {
                            setSnap(await platform.supportSnapshot(d.id))
                          } catch {
                            notify.error(t('console.detail.failed'))
                          } finally {
                            setBusy(null)
                          }
                        })()
                      }
                    >
                      {t('console.support.open')}
                    </Button>
                    {snap && (
                      <div
                        className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] p-3 text-small"
                        data-testid="support-snapshot"
                      >
                        <p className="font-medium text-[var(--text-primary)]">{t('console.support.snapshot')}</p>
                        <p className="mt-1 text-caption text-[var(--text-tertiary)]">
                          {t('console.detail.setup', { done: snap.setup.completed, total: snap.setup.total })}
                        </p>
                        <p className="mt-2 text-caption font-medium text-[var(--text-secondary)]">
                          {t('console.support.entities', { count: snap.entities.length })}
                        </p>
                        <ul className="text-caption text-[var(--text-primary)]">
                          {snap.entities.map((e) => (
                            <li key={e.id}>{e.name}</li>
                          ))}
                        </ul>
                        <p className="mt-2 text-caption font-medium text-[var(--text-secondary)]">
                          {t('console.support.members', { count: snap.members.length })}
                        </p>
                        <ul className="text-caption text-[var(--text-primary)]">
                          {snap.members.map((m) => (
                            <li key={m.email}>
                              {m.name} · {m.email}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                ) : pending ? (
                  <p className="text-small text-[var(--text-secondary)]">
                    {t('console.support.waiting', { minutes: pending.duration_minutes })}
                  </p>
                ) : (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_140px_auto] sm:items-end">
                    <div>
                      <label
                        htmlFor="support-reason"
                        className="mb-1.5 block text-[length:var(--text-sm)] font-medium text-[var(--text-primary)]"
                      >
                        {t('console.support.reason')}
                      </label>
                      <input
                        id="support-reason"
                        className={inputClass}
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        placeholder={t('console.support.reasonPlaceholder')}
                      />
                    </div>
                    <Select
                      label={t('console.support.duration')}
                      value={minutes}
                      onChange={(e) => setMinutes(e.target.value)}
                      options={[30, 60, 120, 240].map((m) => ({
                        value: String(m),
                        label:
                          m < 60
                            ? t('console.support.minutes', { count: m })
                            : t('console.support.hours', { count: m / 60 }),
                      }))}
                    />
                    <Button
                      size="md"
                      variant="secondary"
                      disabled={reason.trim().length < 5 || d.status !== 'active'}
                      loading={busy === 'support'}
                      onClick={() =>
                        void run(
                          'support',
                          () => platform.requestSupport(d.id, reason.trim(), Number(minutes)),
                          t('console.support.requested'),
                        )
                      }
                    >
                      {t('console.support.request')}
                    </Button>
                  </div>
                )}
                {d.supportGrants.length > 0 && (
                  <ul className="mt-3 space-y-1 text-caption text-[var(--text-tertiary)]">
                    {d.supportGrants.slice(0, 5).map((g) => (
                      <li key={g.id}>
                        {f.dateTime(g.requested_at)} · {t(`console.support.status.${g.status}`)} · {g.reason}
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section
                aria-labelledby="t-danger"
                className="rounded-[var(--radius-lg)] border border-[var(--status-danger-line,var(--border-subtle))] p-3"
              >
                <h3 id="t-danger" className="text-small font-semibold text-[var(--status-danger)]">
                  {t('console.detail.danger')}
                </h3>
                {d.status === 'active' ? (
                  <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto] sm:items-end">
                    <div>
                      <label
                        htmlFor="suspend-reason"
                        className="mb-1.5 block text-[length:var(--text-sm)] font-medium text-[var(--text-primary)]"
                      >
                        {t('console.detail.suspendReason')}
                      </label>
                      <input
                        id="suspend-reason"
                        className={inputClass}
                        value={suspendReason}
                        onChange={(e) => setSuspendReason(e.target.value)}
                      />
                    </div>
                    <Button
                      variant="danger"
                      disabled={suspendReason.trim().length < 3}
                      loading={busy === 'suspend'}
                      onClick={() => void suspend()}
                    >
                      {t('console.detail.suspend')}
                    </Button>
                  </div>
                ) : (
                  <div className="mt-2 flex flex-wrap items-center gap-3">
                    <p className="flex-1 text-small text-[var(--text-secondary)]">
                      {t('console.detail.suspendedNote', {
                        date: f.date(d.suspendedAt),
                        reason: d.suspendedReason ?? '',
                      })}
                    </p>
                    <Button
                      variant="secondary"
                      loading={busy === 'reactivate'}
                      onClick={() =>
                        void run('reactivate', () => platform.reactivate(d.id), t('console.detail.reactivated'))
                      }
                    >
                      {t('console.detail.reactivate')}
                    </Button>
                  </div>
                )}
              </section>

              {d.audit.length > 0 && (
                <section aria-labelledby="t-activity">
                  <h3 id="t-activity" className="mb-2 type-h3 text-[var(--text-primary)]">
                    {t('console.detail.activity')}
                  </h3>
                  <ul className="space-y-1 text-caption">
                    {d.audit.map((a) => (
                      <li key={a.id} className="flex gap-2">
                        <span className="tabular-nums text-[var(--text-tertiary)]">{f.dateTime(a.created_at)}</span>
                        <span className="text-[var(--text-primary)]">
                          {t(`console.actions.${a.action.replace(/\./g, '_')}`, { defaultValue: a.action })}
                        </span>
                        <span className="truncate text-[var(--text-tertiary)]">{a.operator_email}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
          )
        }
      </StateBoundary>
    </SideSheet>
  )
}
