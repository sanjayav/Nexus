import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { motion } from 'framer-motion'
import { StatusPill } from '../../../ui'
import { staggerDelay, barGrow } from '../../../ui/motion'
import type { PcafAsset } from '../api'
import { dqTone, num, usePcafFormat } from './format'

const DQ_LEVELS = [1, 2, 3, 4, 5] as const
const grow = (share: number, i: number) => barGrow(share * 100, staggerDelay(i))

/** Share of outstanding at each PCAF data-quality score (1 best – 5). */
export default function DqProfile({ assets, className = '' }: { assets: PcafAsset[]; className?: string }) {
  const { t } = useTranslation()
  const { f, money } = usePcafFormat()
  const rows = useMemo(() => {
    const total = assets.reduce((s, a) => s + num(a.outstanding_amount), 0)
    return DQ_LEVELS.map((level) => {
      const out = assets
        .filter((a) => Math.round(num(a.data_quality_score)) === level)
        .reduce((s, a) => s + num(a.outstanding_amount), 0)
      return { level, out, share: total > 0 ? out / total : 0 }
    })
  }, [assets])

  return (
    <section className={`surface-paper p-5 flex flex-col ${className}`} aria-labelledby="pcaf-dq">
      <h2 id="pcaf-dq" className="type-h3 text-[var(--text-primary)]">
        {t('pcaf.dq.title')}
      </h2>
      <p className="text-caption text-[var(--text-tertiary)] mt-0.5">{t('pcaf.dq.subtitle')}</p>
      {assets.length === 0 ? (
        <p className="mt-6 text-small text-[var(--text-tertiary)]">{t('pcaf.charts.empty')}</p>
      ) : (
        <ul className="mt-4 space-y-3.5">
          {rows.map((r, i) => {
            const tone = dqTone(r.level)
            return (
              <li key={r.level}>
                <div className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-2 min-w-0">
                    <StatusPill tone={tone} size="sm">
                      {t('pcaf.dq.level', { n: r.level })}
                    </StatusPill>
                    <span className="text-caption text-[var(--text-secondary)] truncate">
                      {t(`pcaf.dq.desc${r.level}`)}
                    </span>
                  </span>
                  <span
                    className="text-caption tabular-nums text-[var(--text-primary)] font-semibold whitespace-nowrap"
                    title={money(r.out)}
                  >
                    {f.percent(r.share, { ratio: true, precision: r.share > 0 && r.share < 0.1 ? 1 : 0 })}
                  </span>
                </div>
                <div className="mt-1.5 h-1.5 rounded-full bg-[var(--bg-tertiary)] overflow-hidden">
                  <motion.div
                    className="h-full w-full rounded-full"
                    initial={grow(r.share, i).initial}
                    animate={grow(r.share, i).animate}
                    transition={grow(r.share, i).transition}
                    style={{ ...grow(r.share, i).style, background: `var(--status-${tone})` }}
                  />
                </div>
              </li>
            )
          })}
        </ul>
      )}
      <p className="mt-auto pt-4 text-caption text-[var(--text-tertiary)]">{t('pcaf.dq.footnote')}</p>
    </section>
  )
}
