import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ArrowRight } from 'lucide-react'
import { Meter } from '../../../ui'
import type { CoverageRow } from './model'

/** Material topics, least-reported first: approved share of each topic's linked disclosures. */
export default function MaterialityCoverage({ rows }: { rows: CoverageRow[] }) {
  const { t } = useTranslation()
  return (
    <div className="flex h-full flex-col gap-3">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="type-h3 text-[var(--text-primary)]">{t('analytics.materiality.title')}</h3>
        <Link
          to="/admin/materiality"
          className="inline-flex items-center gap-1 text-caption font-medium text-[var(--color-brand)] hover:underline"
        >
          {t('analytics.materiality.manage')} <ArrowRight className="h-3 w-3" aria-hidden />
        </Link>
      </div>
      <ul className="surface-paper flex-1 divide-y divide-[var(--border-subtle)]" data-testid="materiality-coverage">
        {rows.map((r) => (
          <li key={r.topic.id} className="px-5 py-3.5">
            <Meter
              value={r.approvedPct}
              tone={r.approvedPct === 100 ? 'success' : 'brand'}
              caption={<span className="font-medium text-[var(--text-primary)]">{r.topic.topic_name}</span>}
              valueText={t('analytics.materiality.approvedOf', { approved: r.approved, total: r.total })}
              label={r.topic.topic_name}
            />
            {r.coveragePct < 100 && (
              <div className="mt-1.5 text-caption text-[var(--text-tertiary)]">
                <span
                  className="mr-1.5 inline-block h-1.5 w-1.5 rounded-full bg-[var(--status-warning)] align-middle"
                  aria-hidden
                />
                {t('analytics.materiality.unassigned', { count: r.total - r.covered })}
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}
