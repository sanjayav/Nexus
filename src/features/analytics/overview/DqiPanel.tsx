import { motion, useReducedMotion } from 'framer-motion'
import { useTranslation } from 'react-i18next'
import { NumberTicker, Progress, StatusPill } from '../../../ui'
import { ease } from '../../../ui/motion'
import { scoreTone, type Dqi, type ScoreTone } from './model'
import useScoreLabel from './useScoreLabel'

const TONE_FILL: Record<ScoreTone, string> = {
  success: 'var(--status-success)',
  warning: 'var(--status-warning)',
  danger: 'var(--status-danger)',
}
/** Where each component's weight begins on the ring (35 / 15 / 20 / 15 / 15). */
const WEIGHT_TICKS = [0, 35, 50, 70, 85]

/** Composite data-quality ring and its five weighted components. */
export default function DqiPanel({ dqi }: { dqi: Dqi }) {
  const { t } = useTranslation()
  return (
    <div
      className="surface-paper grid grid-cols-1 items-center gap-8 p-5 sm:p-6 lg:grid-cols-[200px_minmax(0,1fr)] lg:gap-12"
      data-testid="dqi-panel"
    >
      <DqiRing score={dqi.composite} />
      <ul className="divide-y divide-[var(--border-subtle)]">
        {dqi.components.map((c) => {
          const label = t(`analytics.dqi.components.${c.key}.label`)
          return (
            <li
              key={c.key}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-2 py-3 first:pt-0 last:pb-0 sm:grid-cols-[minmax(128px,168px)_minmax(0,1fr)_56px]"
            >
              <div className="min-w-0">
                <div className="text-small font-medium text-[var(--text-primary)]">{label}</div>
                <div className="text-caption text-[var(--text-tertiary)]">
                  {t('analytics.dqi.weight', { pct: c.weight })}
                </div>
              </div>
              <div className="order-3 col-span-2 min-w-0 sm:order-none sm:col-span-1">
                <Progress value={c.value} tone={scoreTone(c.value)} label={label} />
                <div className="mt-1.5 text-caption text-[var(--text-tertiary)]">
                  {t(`analytics.dqi.components.${c.key}.hint`, c.hintVars)}
                </div>
              </div>
              <NumberTicker
                value={c.value}
                className="type-figure text-right text-[22px] leading-7 text-[var(--text-primary)]"
              />
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function DqiRing({ score }: { score: number }) {
  const { t } = useTranslation()
  const reduce = useReducedMotion()
  const labelOf = useScoreLabel()
  const radius = 84
  const c = 2 * Math.PI * radius
  const tone = scoreTone(score)
  const label = labelOf(score)
  return (
    <figure
      className="relative mx-auto h-[200px] w-[200px]"
      role="img"
      aria-label={t('analytics.dqi.ring.aria', { score, label })}
    >
      <svg width={200} height={200} viewBox="0 0 200 200" aria-hidden>
        <circle cx={100} cy={100} r={radius} fill="none" stroke="var(--bg-tertiary)" strokeWidth={8} />
        <motion.circle
          cx={100}
          cy={100}
          r={radius}
          fill="none"
          stroke={TONE_FILL[tone]}
          strokeWidth={8}
          strokeLinecap="round"
          strokeDasharray={`${c} ${c}`}
          initial={reduce ? false : { strokeDashoffset: c }}
          animate={{ strokeDashoffset: c - (score / 100) * c }}
          transition={{ duration: 1, ease: ease.out, delay: 0.1 }}
          transform="rotate(-90 100 100)"
        />
        {WEIGHT_TICKS.map((p) => {
          const a = (p / 100) * 2 * Math.PI - Math.PI / 2
          return (
            <line
              key={p}
              x1={100 + Math.cos(a) * 78}
              y1={100 + Math.sin(a) * 78}
              x2={100 + Math.cos(a) * 90}
              y2={100 + Math.sin(a) * 90}
              stroke="var(--bg-primary)"
              strokeWidth={2}
            />
          )
        })}
      </svg>
      <figcaption className="absolute inset-0 flex flex-col items-center justify-center gap-2">
        <NumberTicker value={score} className="type-figure text-[48px] leading-none text-[var(--text-primary)]" />
        <StatusPill tone={tone}>{label}</StatusPill>
        <span className="text-caption text-[var(--text-tertiary)]">{t('analytics.dqi.ring.composite')}</span>
      </figcaption>
    </figure>
  )
}
