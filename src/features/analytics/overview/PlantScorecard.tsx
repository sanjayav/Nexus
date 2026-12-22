import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ArrowRight } from 'lucide-react'
import { Progress, Table, TableFrame, Td, Th, Tr } from '../../../ui'
import { useFmt } from '../../../lib/fmt'
import { scoreTone, type PlantScore } from './model'

const Count = ({ n }: { n: number }) =>
  n === 0 ? (
    <span className="text-[var(--text-quaternary)]">—</span>
  ) : (
    <span className="font-medium text-[var(--status-danger)]">{n}</span>
  )

/** Sites ranked by score: 60 % completion, 20 % free of rework, 20 % on time. */
export default function PlantScorecard({ rows }: { rows: PlantScore[] }) {
  const { t } = useTranslation()
  const f = useFmt()
  return (
    <div className="flex h-full flex-col gap-3">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="type-h3 text-[var(--text-primary)]">{t('analytics.plant.title')}</h3>
        <Link
          to="/aggregator"
          className="inline-flex items-center gap-1 text-caption font-medium text-[var(--color-brand)] hover:underline"
        >
          {t('analytics.plant.rollup')} <ArrowRight className="h-3 w-3" aria-hidden />
        </Link>
      </div>
      <TableFrame className="flex-1">
        <Table data-testid="plant-scorecard">
          <thead>
            <tr>
              <Th>{t('analytics.plant.columns.plant')}</Th>
              <Th className="w-[38%]">{t('analytics.plant.columns.score')}</Th>
              <Th numeric className="hidden sm:table-cell">
                {t('analytics.plant.columns.reject')}
              </Th>
              <Th numeric className="hidden sm:table-cell">
                {t('analytics.plant.columns.overdue')}
              </Th>
              <Th numeric className="hidden sm:table-cell">
                {t('analytics.plant.columns.days')}
              </Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <Tr key={r.plant.id}>
                <Td>
                  <div className="max-w-[200px] truncate font-medium text-[var(--text-primary)]">{r.plant.name}</div>
                  <div className="text-caption text-[var(--text-tertiary)]">
                    {t('analytics.plant.complete', { pct: r.completion })}
                  </div>
                </Td>
                <Td>
                  <span className="flex items-center gap-3">
                    <span className="w-7 text-right font-medium tabular-nums text-[var(--text-primary)]">
                      {r.score}
                    </span>
                    <Progress
                      value={r.score}
                      tone={scoreTone(r.score)}
                      label={t('analytics.plant.scoreAria', { score: r.score })}
                    />
                  </span>
                </Td>
                <Td numeric className="hidden sm:table-cell">
                  <Count n={r.rejected} />
                </Td>
                <Td numeric className="hidden sm:table-cell">
                  <Count n={r.overdue} />
                </Td>
                <Td numeric muted className="hidden whitespace-nowrap sm:table-cell">
                  {r.avgDays != null
                    ? t('analytics.plant.daysValue', { days: f.number(r.avgDays, { maxFraction: 0 }) })
                    : '—'}
                </Td>
              </Tr>
            ))}
          </tbody>
        </Table>
      </TableFrame>
    </div>
  )
}
