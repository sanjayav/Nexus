import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BellRing } from 'lucide-react'
import { Button, notify } from '../../../ui'
import { home as homeApi, ApiError } from '../../../lib/api'
import { useFmt } from '../../../lib/fmt'
import type { OwnerOverdue } from '../../../../shared/home'
import HomeCard, { CardEmpty } from './HomeCard'

const WINDOW_MS = 24 * 3600 * 1000

/**
 * Overdue by owner with 催办. One click reminds the owner about each of their
 * overdue items (E2's chase-assignment, at most one reminder per item per 24 h,
 * enforced on the server). The button is offered only to roles the server lets chase.
 */
export default function OverdueBlock({ owners, canChase, onChased }: { owners: OwnerOverdue[]; canChase: boolean; onChased: () => void }) {
  const { t } = useTranslation()
  const f = useFmt()
  const [busy, setBusy] = useState<string | null>(null)
  const [done, setDone] = useState<Set<string>>(new Set())

  const chase = async (o: OwnerOverdue) => {
    const key = o.userId ?? o.email
    setBusy(key)
    let sent = 0, tooSoon = 0, failed = 0
    for (const id of o.assignmentIds.slice(0, 20)) {
      try { await homeApi.chase(id); sent++ }
      catch (e) {
        const code = e instanceof ApiError ? (e.body as { code?: string } | undefined)?.code : undefined
        if (code === 'chase_too_soon') tooSoon++
        else failed++
      }
    }
    setBusy(null)
    if (sent > 0) {
      setDone(s => new Set(s).add(key))
      notify.success(t('home.overdue.chased', { name: o.name, count: sent }))
      onChased()
    } else if (tooSoon > 0 && failed === 0) {
      notify.info(t('home.overdue.limit'))
    } else {
      notify.error(t('home.overdue.failed'))
    }
  }

  return (
    <HomeCard id="home-overdue" title={t('home.overdue.title')} subtitle={owners.length > 0 ? t('home.overdue.limit') : undefined}>
      {owners.length === 0 ? (
        <CardEmpty title={t('home.overdue.emptyTitle')} />
      ) : (
        <ul className="divide-y divide-[var(--border-subtle)]">
          {owners.map(o => {
            const key = o.userId ?? o.email
            const recent = o.lastChasedAt && Date.now() - Date.parse(o.lastChasedAt) < WINDOW_MS
            return (
              <li key={key} className="py-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5" data-owner={o.email}>
                <div className="flex-1 min-w-[160px]">
                  <p className="type-small font-medium text-[var(--text-primary)] break-words">{o.name}</p>
                  <p className="type-caption text-[var(--text-tertiary)]">
                    <span className="text-[var(--status-danger)] font-medium">{t('home.overdue.items', { count: o.count })}</span>
                    {' · '}{t('home.overdue.oldest', { date: f.date(o.oldestDue, { style: 'short' }) })}
                    {o.lastChasedAt && <>{' · '}{t('home.overdue.lastChased', { when: f.relative(o.lastChasedAt) })}</>}
                  </p>
                </div>
                {canChase && (
                  <Button
                    size="sm"
                    variant="secondary"
                    icon={<BellRing className="w-3.5 h-3.5" aria-hidden />}
                    loading={busy === key}
                    disabled={busy !== null || done.has(key) || !!recent}
                    onClick={() => chase(o)}
                    aria-label={t('home.overdue.chaseAria', { name: o.name })}
                  >
                    {done.has(key) || recent ? t('home.overdue.chasedShort') : t('home.overdue.chase')}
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
