import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { motion, useReducedMotion } from 'framer-motion'
import { useFmt } from '../../../lib/fmt'
import { barGrow } from '../../../ui/motion'
import { preferredByPublisher, type FactorRow } from './model'

/**
 * Where the preferred factors come from: one bar per publisher (share of the
 * preferred set), with what each publisher is and when it wins.
 */
export default function Publishers({ rows, isCn }: { rows: FactorRow[]; isCn: boolean }) {
  const { t } = useTranslation()
  const f = useFmt()
  const reduce = useReducedMotion()
  const data = useMemo(() => preferredByPublisher(rows), [rows])
  const total = data.reduce((a, d) => a + d.count, 0)
  if (total === 0) return null
  const max = data[0]?.count ?? 1

  return (
    <ul className="divide-y divide-[var(--border-subtle)]" aria-label={t('efLibrary.references.chartLabel')}>
      {data.map((d, i) => {
        const share = d.count / total
        return (
          <li key={d.id} className="grid gap-x-8 gap-y-1.5 py-3.5 md:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
            <div className="min-w-0">
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-small font-medium text-[var(--text-primary)]">
                  {t(`efLibrary.references.${d.id}.name`)}
                </span>
                <span className="whitespace-nowrap text-caption tabular-nums text-[var(--text-secondary)]">
                  {t('efLibrary.references.count', { count: d.count, share: f.percent(share, { ratio: true }) })}
                </span>
              </div>
              <div
                className="mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--bg-tertiary)]"
                role="img"
                aria-label={t('efLibrary.references.barAria', {
                  name: t(`efLibrary.references.${d.id}.name`),
                  count: d.count,
                })}
              >
                <motion.div
                  className="h-full rounded-full bg-[var(--color-signal)]"
                  {...(reduce
                    ? { style: { width: `${(d.count / max) * 100}%` } }
                    : barGrow((d.count / max) * 100, Math.min(i, 8) * 0.03))}
                />
              </div>
            </div>
            <p className="text-small text-[var(--text-secondary)]">{t(`efLibrary.references.${d.id}.desc`)}</p>
          </li>
        )
      })}
      {isCn && (
        <li className="pt-3 text-caption text-[var(--text-tertiary)]">{t('efLibrary.references.subtitleCn')}</li>
      )}
    </ul>
  )
}
