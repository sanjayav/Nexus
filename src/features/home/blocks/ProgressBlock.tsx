import { useTranslation } from 'react-i18next'
import { getFramework } from '../../../lib/frameworks'
import type { HeatRow, HomeProgress } from '../../../../shared/home'
import HomeCard, { CardEmpty } from './HomeCard'

const COLUMNS = ['not_started', 'in_progress', 'rejected', 'submitted', 'reviewed', 'approved'] as const
const TONE: Record<(typeof COLUMNS)[number] | 'overdue', string> = {
  not_started: 'var(--text-tertiary)',
  in_progress: 'var(--status-warning)',
  rejected: 'var(--status-danger)',
  submitted: 'var(--status-info)',
  reviewed: 'var(--status-info)',
  approved: 'var(--status-success)',
  overdue: 'var(--status-danger)',
}

/** Heat-map: rows (framework or unit) × workflow status. Cell shade = share of the row; the count is always printed. */
export function Heatmap({
  id,
  rows,
  rowHeader,
  label,
}: {
  id: string
  rows: HeatRow[]
  rowHeader: string
  label: (r: HeatRow) => string
}) {
  const { t } = useTranslation()
  return (
    <div className="overflow-x-auto -mx-1 px-1" role="region" aria-labelledby={`${id}-caption`} tabIndex={0}>
      <table className="w-full min-w-[520px] border-separate border-spacing-[3px] text-caption" data-heatmap={id}>
        <caption id={`${id}-caption`} className="sr-only">
          {rowHeader}
        </caption>
        <thead>
          <tr>
            <th scope="col" className="text-left font-medium text-[var(--text-tertiary)] px-1">
              {rowHeader}
            </th>
            {COLUMNS.map((c) => (
              <th key={c} scope="col" className="font-medium text-[var(--text-tertiary)] px-1 whitespace-nowrap">
                {t(`home.status.${c}`)}
              </th>
            ))}
            <th scope="col" className="font-medium text-[var(--status-danger)] px-1 whitespace-nowrap">
              {t('home.status.overdue')}
            </th>
            <th scope="col" className="font-medium text-[var(--text-tertiary)] px-1">
              {t('home.progress.total')}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key}>
              <th
                scope="row"
                className="text-left font-medium text-[var(--text-secondary)] px-1 max-w-[180px] truncate"
                title={label(r)}
              >
                {label(r)}
              </th>
              {COLUMNS.map((c) => (
                <Cell key={c} n={r.counts[c]} total={r.total} color={TONE[c]} />
              ))}
              <Cell n={r.overdue} total={r.total} color={TONE.overdue} />
              <td className="text-center tabular-nums text-[var(--text-secondary)] px-1">{r.total}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function Cell({ n, total, color }: { n: number; total: number; color: string }) {
  const share = total > 0 ? n / total : 0
  const pct = n === 0 ? 0 : Math.round(12 + share * 58)
  return (
    <td
      className="h-8 min-w-[52px] text-center tabular-nums rounded-[var(--radius-sm)]"
      style={{
        background: n === 0 ? 'var(--bg-secondary)' : `color-mix(in srgb, ${color} ${pct}%, var(--bg-primary))`,
        color: share > 0.55 ? 'var(--bg-primary)' : n === 0 ? 'var(--text-tertiary)' : 'var(--text-primary)',
      }}
    >
      {n}
    </td>
  )
}

export default function ProgressBlock({ progress, can }: { progress: HomeProgress; can: (to: string) => boolean }) {
  const { t, i18n } = useTranslation()
  const zh = i18n.language.startsWith('zh')
  const manage = can('/admin/assignments') ? { to: '/admin/assignments', label: t('home.progress.manage') } : null
  const fwLabel = (r: HeatRow) => {
    const f = getFramework(r.key)
    return f ? (zh && f.nameZh ? f.nameZh : f.code) : r.key
  }
  const empty = progress.byFramework.length === 0
  return (
    <HomeCard
      id="home-progress"
      title={t('home.progress.title')}
      subtitle={progress.orgWide ? undefined : t('home.progress.scopeNote')}
      link={manage}
    >
      {empty ? (
        <CardEmpty title={t('home.progress.emptyTitle')} body={t('home.progress.emptyBody')} />
      ) : (
        <div className="space-y-5">
          <div>
            <h3 className="text-caption font-medium text-[var(--text-secondary)] mb-2">
              {t('home.progress.byFramework')}
            </h3>
            <Heatmap
              id="heat-framework"
              rows={progress.byFramework}
              rowHeader={t('home.progress.framework')}
              label={fwLabel}
            />
          </div>
          <div>
            <h3 className="text-caption font-medium text-[var(--text-secondary)] mb-2">
              {t('home.progress.byEntity')}
            </h3>
            <Heatmap
              id="heat-entity"
              rows={progress.byEntity}
              rowHeader={t('home.progress.entity')}
              label={(r) => r.label || t('home.progress.noEntity')}
            />
          </div>
        </div>
      )}
    </HomeCard>
  )
}
