import { useTranslation } from 'react-i18next'
import type { HomeDeadline, HomeResponse } from '../../../../shared/home'
import { useFmt } from '../../../lib/fmt'
import { StatLedger, type StatLedgerItem } from '../../../ui'
import { completion, nextDeadline, type NextAction } from '../model'
import NeedsYou from './NeedsYou'

/**
 * Board and management: the one action first, then three plain figures on a
 * hairline strip — how much of the year's data is approved, how long until
 * the deadline, how far the report is. No tables, no jargon.
 */
export default function ExecutiveLead({
  data,
  action,
  fallback,
}: {
  data: HomeResponse
  action: NextAction | null
  fallback: NextAction | null
}) {
  const { t } = useTranslation()
  const f = useFmt()
  const c = completion(data)
  const d = nextDeadline(data.deadlines)
  const report = data.summary?.report
  const label = (x: HomeDeadline) =>
    x.kind === 'internal' ? t('home.deadline.internal') : (x.title ?? t('home.deadline.exchange'))

  const items: StatLedgerItem[] = []
  if (c)
    items.push({
      id: 'approved',
      label: t('home.exec.approved'),
      value: Math.round((c.approved / c.total) * 100),
      format: 'integer',
      unit: '%',
      tone: c.overdue > 0 ? 'warning' : undefined,
      hint: t('home.exec.approvedHint', { approved: c.approved, total: c.total }),
    })
  if (d)
    items.push({
      id: 'deadline',
      label: d.daysLeft < 0 ? t('home.exec.daysLate') : t('home.exec.daysLeft'),
      value: Math.abs(d.daysLeft),
      format: 'integer',
      tone: d.daysLeft < 0 ? 'danger' : d.daysLeft <= 30 ? 'warning' : undefined,
      hint: (
        <span data-deadline={d.kind}>
          {label(d)} · {f.date(d.date)}
        </span>
      ),
    })
  if (report)
    items.push(
      report.signatures
        ? {
            id: 'report',
            label: t('home.exec.signatures'),
            value: `${report.signatures.signed} / ${report.signatures.required}`,
            hint: report.title,
          }
        : {
            id: 'report',
            label: t('home.exec.chapters'),
            value: `${report.sections.final} / ${report.sections.total}`,
            hint: report.title,
          },
    )

  return (
    <div className="space-y-section" data-home-block="executive">
      <NeedsYou action={action ?? fallback} />
      {items.length > 0 && <StatLedger items={items} aria-label={t('home.exec.aria')} />}
    </div>
  )
}
