import { useTranslation } from 'react-i18next'
import { motion } from 'framer-motion'
import { Send } from 'lucide-react'
import { Avatar } from '../../../ui'
import { useFmt } from '../../../lib/fmt'
import { CHECK_IDS, KPIS, changePct } from '../mock'
import { Change, CountUp, Group, Reveal, Tick, Working } from '../parts'
import { EASE, useStage } from '../stage'

/**
 * Review: validation checks tick off, the year is set against the last one,
 * evidence coverage is measured, and the pack goes to a named reviewer, who
 * makes the decision.
 */
export default function ReviewStage() {
  const { t } = useTranslation()
  const f = useFmt()
  const { beat, config, totals, instant } = useStage()
  const whole = (n: number) => f.number(Math.round(n), { precision: 0 })
  const pct = (n: number) => `${f.number(n, { precision: 1, signed: true })}%`
  const reviewer = t('future.mock.people.lin.name')
  const approved = beat >= 4

  return (
    <div className="grid gap-x-10 gap-y-7 md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <Reveal at={0}>
        <Group label={t('future.review.checks')}>
          <ul className="space-y-2.5 text-small">
            {CHECK_IDS.map((id, i) => (
              <li key={id} className="flex items-start gap-2.5">
                <Tick on={beat >= 0} delay={0.35 + i * 0.3} className="mt-0.5" />
                <span className="text-[var(--text-primary)]">
                  {t(`future.review.check.${id}`, { year: config.year })}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-4 border-t border-[var(--border-subtle)] pt-3 text-small text-[var(--text-secondary)]">
            <span className="font-medium text-[var(--text-primary)]">
              {t('future.review.checked', { n: whole(totals.values) })}
            </span>
            {' · '}
            {t('future.review.needPerson', { n: totals.flagged })}
          </p>
        </Group>
      </Reveal>

      <Reveal at={1}>
        <Group label={t('future.review.compare', { prev: config.year - 1 })}>
          <table className="w-full text-small">
            <thead>
              <tr className="border-b border-[var(--border-default)] text-caption text-[var(--text-tertiary)]">
                <th scope="col" className="h-8 text-left font-medium">
                  {t('future.review.colMetric')}
                </th>
                <th scope="col" className="h-8 text-right font-medium tabular-nums">
                  {config.year}
                </th>
                <th scope="col" className="hidden h-8 text-right font-medium tabular-nums sm:table-cell">
                  {config.year - 1}
                </th>
                <th scope="col" className="h-8 w-[76px] text-right font-medium">
                  <span className="sr-only">{t('future.review.compare', { prev: config.year - 1 })}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {KPIS.map((k) => (
                <tr key={k.id} className="border-b border-[var(--border-subtle)]">
                  <th scope="row" className="h-9 pr-3 text-left font-normal text-[var(--text-primary)]">
                    {t(`future.review.kpi.${k.id}`)}
                    {k.unit && <span className="ml-1.5 text-caption text-[var(--text-tertiary)]">{k.unit}</span>}
                  </th>
                  <td className="whitespace-nowrap text-right font-medium tabular-nums text-[var(--text-primary)]">
                    {f.number(k.current, { precision: k.precision ?? 0 })}
                  </td>
                  <td className="hidden pl-4 text-right tabular-nums text-[var(--text-tertiary)] sm:table-cell">
                    {f.number(k.previous, { precision: k.precision ?? 0 })}
                  </td>
                  <td className="whitespace-nowrap pl-3 text-right text-caption">
                    <Change pct={changePct(k)} format={pct} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Group>
      </Reveal>

      <Reveal at={2}>
        <Group label={t('future.review.evidence')}>
          <div className="flex items-center gap-4">
            <Ring
              pct={totals.evidencePct}
              shown={beat >= 2}
              instant={instant}
              label={t('future.review.evidenceAria', { pct: f.number(totals.evidencePct, { precision: 1 }) })}
            />
            <div className="min-w-0">
              <p className="type-figure text-[var(--text-primary)]">
                <CountUp value={totals.evidencePct} format={(n) => f.number(n, { precision: 1 })} active={beat >= 2} />
                <span className="figure-minor ml-0.5">%</span>
              </p>
              <p className="mt-1 text-small text-[var(--text-secondary)]">
                {t('future.review.evidenceBody', { linked: whole(totals.evidenceLinked), total: whole(totals.values) })}
              </p>
            </div>
          </div>
        </Group>
      </Reveal>

      <Reveal at={3}>
        <Group label={t('future.review.approval')}>
          <div
            data-testid="future-approval"
            data-approved={approved}
            className="rounded-control border border-[var(--border-default)] bg-[var(--bg-secondary)] p-4"
          >
            <div className="flex items-center gap-3">
              <Avatar name={reviewer} size="md" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-small font-medium text-[var(--text-primary)]">{reviewer}</p>
                <p className="truncate text-caption text-[var(--text-tertiary)]">{t('future.mock.people.lin.role')}</p>
              </div>
              <span className="flex flex-shrink-0 items-center gap-1.5 text-caption font-medium text-[var(--text-primary)]">
                {approved ? <Tick on /> : <Working />}
                {approved ? t('future.review.approved') : t('future.review.waiting')}
              </span>
            </div>
            <div className="relative mt-3 min-h-[44px]">
              <motion.p
                initial={false}
                animate={{ opacity: approved ? 0 : 1 }}
                transition={instant ? { duration: 0 } : { duration: 0.2 }}
                aria-hidden={approved ? true : undefined}
                className="absolute inset-0 flex items-center gap-2 text-small text-[var(--text-secondary)]"
              >
                <Send aria-hidden className="h-3.5 w-3.5 flex-shrink-0" strokeWidth={1.5} />
                {t('future.review.sent')}
              </motion.p>
              <motion.blockquote
                initial={false}
                animate={{ opacity: approved ? 1 : 0, transform: approved ? 'translateY(0px)' : 'translateY(4px)' }}
                transition={instant ? { duration: 0 } : { duration: 0.32, ease: EASE, delay: approved ? 0.15 : 0 }}
                aria-hidden={approved ? undefined : true}
                className="m-0 border-l-2 border-[var(--border-strong)] pl-3 text-small text-[var(--text-primary)]"
              >
                {t('future.review.comment')}
              </motion.blockquote>
            </div>
          </div>
          <p className="mt-3 text-small font-medium text-[var(--text-primary)]">{t('future.review.control')}</p>
        </Group>
      </Reveal>
    </div>
  )
}

const R = 26
const CIRC = 2 * Math.PI * R

function Ring({ pct, shown, instant, label }: { pct: number; shown: boolean; instant: boolean; label: string }) {
  return (
    <svg role="img" aria-label={label} viewBox="0 0 64 64" width="64" height="64" className="flex-shrink-0 -rotate-90">
      <circle cx="32" cy="32" r={R} fill="none" stroke="var(--bg-tertiary)" strokeWidth="6" />
      <motion.circle
        cx="32"
        cy="32"
        r={R}
        fill="none"
        stroke="var(--color-accent)"
        strokeWidth="6"
        strokeLinecap="round"
        strokeDasharray={CIRC}
        initial={false}
        animate={{ strokeDashoffset: shown ? CIRC * (1 - pct / 100) : CIRC }}
        transition={instant ? { duration: 0 } : { duration: 1.1, ease: EASE }}
      />
    </svg>
  )
}
