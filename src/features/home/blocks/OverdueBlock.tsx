import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BellRing } from 'lucide-react'
import { Button, notify } from '../../../ui'
import { useFmt } from '../../../lib/fmt'
import type { OwnerOverdue } from '../../../../shared/home'
import { useChaseOwner } from '../queries'
import HomeCard, { CardEmpty } from './HomeCard'

const WINDOW_MS = 24 * 3600 * 1000

/**
 * Overdue by owner with 催办. One click reminds the owner about each of their
 * overdue items (at most one reminder per item per 24 h, enforced on the
 * server). The bar shows each owner's share of the overdue work. The button is
 * offered only to roles the server lets chase.
 */
export default function OverdueBlock({ owners, canChase }: { owners: OwnerOverdue[]; canChase: boolean }) {
  const { t } = useTranslation()
  const f = useFmt()
  const chase = useChaseOwner()
  const [busy, setBusy] = useState<string | null>(null)
  const [done, setDone] = useState<ReadonlySet<string>>(new Set())
  const max = Math.max(1, ...owners.map((o) => o.count))

  const remind = async (o: OwnerOverdue) => {
    const key = o.userId ?? o.email
    setBusy(key)
    try {
      const r = await chase.mutateAsync(o.assignmentIds)
      if (r.sent > 0) {
        setDone((s) => new Set(s).add(key))
        notify.success(t('home.overdue.chased', { name: o.name, count: r.sent }))
      } else if (r.tooSoon > 0 && r.failed === 0) {
        notify.info(t('home.overdue.limit'))
      } else {
        notify.error(t('home.overdue.failed'))
      }
    } finally {
      setBusy(null)
    }
  }

  return (
    <HomeCard
      id="home-overdue"
      title={t('home.overdue.title')}
      tone={owners.length > 0 ? 'danger' : undefined}
      subtitle={owners.length > 0 && canChase ? t('home.overdue.limit') : undefined}
    >
      {owners.length === 0 ? (
        <CardEmpty title={t('home.overdue.emptyTitle')} />
      ) : (
        <ul className="divide-y divide-[var(--border-subtle)]">
          {owners.map((o) => {
            const key = o.userId ?? o.email
            const recent = o.lastChasedAt != null && Date.now() - Date.parse(o.lastChasedAt) < WINDOW_MS
            const reminded = done.has(key) || recent
            return (
              <li key={key} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3" data-owner={o.email}>
                <div className="min-w-[180px] flex-1">
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="truncate text-small font-medium text-[var(--text-primary)]">{o.name}</p>
                    <span className="flex-shrink-0 text-caption font-medium tabular-nums text-[var(--status-danger)]">
                      {t('home.overdue.items', { count: o.count })}
                    </span>
                  </div>
                  <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-[var(--bg-tertiary)]" aria-hidden>
                    <div
                      className="h-full rounded-full bg-[var(--status-danger)] opacity-70"
                      style={{ width: `${(o.count / max) * 100}%` }}
                    />
                  </div>
                  <p className="mt-1.5 text-caption text-[var(--text-tertiary)]">
                    {t('home.overdue.oldest', { date: f.date(o.oldestDue, { style: 'short' }) })}
                    {o.lastChasedAt && (
                      <>
                        {' · '}
                        {t('home.overdue.lastChased', { when: f.relative(o.lastChasedAt) })}
                      </>
                    )}
                  </p>
                </div>
                {canChase && (
                  <Button
                    size="sm"
                    variant="secondary"
                    icon={<BellRing className="h-3.5 w-3.5" aria-hidden />}
                    loading={busy === key}
                    disabled={busy !== null || reminded}
                    onClick={() => void remind(o)}
                    aria-label={t('home.overdue.chaseAria', { name: o.name })}
                  >
                    {reminded ? t('home.overdue.chasedShort') : t('home.overdue.chase')}
                  </Button>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </HomeCard>
  )
}
