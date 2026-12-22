import { useTranslation } from 'react-i18next'
import { useFmt } from '../../../lib/fmt'
import { NumberTicker } from '../../../ui'
import SplitBar from '../../../ui/SplitBar'
import type { IndexSummary } from './useContentIndexModel'

/**
 * The page's lead: the share of disclosures fully reported, one plain
 * sentence, and the part-to-whole bar (full · partial · omitted) on the leaf
 * ramp with exact counts underneath.
 */
export default function IndexHero({ summary, framework }: { summary: IndexSummary; framework: string }) {
  const { t } = useTranslation()
  const f = useFmt()
  return (
    <section aria-labelledby="ci-coverage" className="no-print mb-10">
      <h2 id="ci-coverage" className="text-caption font-medium text-[var(--text-tertiary)]">
        {t('contentIndex.coverage.title')}
      </h2>
      <p className="type-display mt-1 tabular-nums text-[var(--text-primary)]">
        <NumberTicker value={summary.pct} format="percent" />
      </p>
      <p className="text-lead mt-1 max-w-[65ch] text-[var(--text-secondary)]">
        {t('contentIndex.coverage.sentence', {
          fully: f.number(summary.fully),
          total: f.number(summary.total),
          framework,
          partially: f.number(summary.partially),
          omitted: f.number(summary.omitted),
        })}
      </p>
      <SplitBar
        className="mt-5 max-w-[960px]"
        height={10}
        legend
        total={summary.total}
        aria-label={t('contentIndex.coverage.aria', {
          fully: summary.fully,
          partially: summary.partially,
          omitted: summary.omitted,
        })}
        segments={[
          {
            id: 'fully',
            value: summary.fully,
            color: 'var(--chart-s1)',
            label: t('contentIndex.status.fully'),
            display: f.number(summary.fully),
          },
          {
            id: 'partially',
            value: summary.partially,
            color: 'var(--chart-s3)',
            label: t('contentIndex.status.partially'),
            display: f.number(summary.partially),
          },
          {
            id: 'omitted',
            value: summary.omitted,
            color: 'var(--chart-8)',
            label: t('contentIndex.status.omitted'),
            display: f.number(summary.omitted),
          },
        ]}
      />
    </section>
  )
}
