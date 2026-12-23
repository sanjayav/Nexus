import { useTranslation } from 'react-i18next'
import { motion } from 'framer-motion'
import { AlertTriangle, FileSpreadsheet, FileText, Paperclip, Server, Users, type LucideIcon } from 'lucide-react'
import { useFmt } from '../../../lib/fmt'
import {
  ANOMALY,
  BILL,
  COLLECTED,
  SOURCES,
  anomalyCorrected,
  anomalyCorrectedPct,
  anomalyJumpPct,
  type BillField,
  type SourceId,
} from '../mock'
import { CountUp, Group, Reveal, Tick, Working } from '../parts'
import { EASE, useStage } from '../stage'
import { monthBounds } from './format'

const SOURCE_ICONS: Record<SourceId, LucideIcon> = { erp: Server, bills: FileText, hr: Users, sheets: FileSpreadsheet }

/**
 * Collect: sources connect, a bill is read line by line with the evidence
 * marked, data points fill with their units and sources, and one base's
 * figure is flagged with a cause and a fix for a person to confirm.
 */
export default function CollectStage() {
  const { t, i18n } = useTranslation()
  const f = useFmt()
  const { beat, config, totals, playing, instant } = useStage()
  const whole = (n: number) => f.number(Math.round(n), { precision: 0 })
  const one = (n: number) => f.number(n, { precision: 1 })
  const period = monthBounds(config.year, BILL.month, i18n.language)
  const north = t('future.mock.bases.north')

  const billValue: Record<BillField | 'tariff', string> = {
    period: t('future.collect.bill.periodValue', period),
    meter: BILL.meter,
    consumption: `${whole(BILL.kwh)} kWh`,
    tariff: t('future.collect.bill.perKwh', { value: `¥${f.number(BILL.tariff, { precision: 2 })}` }),
    amount: `¥${whole(BILL.amount)}`,
  }
  const billRows = ['period', 'meter', 'consumption', 'tariff', 'amount'] as const

  return (
    <div className="space-y-7">
      <Reveal at={0}>
        <Group label={t('future.collect.sources')}>
          <ul className="grid grid-cols-2 gap-px overflow-hidden rounded-control border border-[var(--border-default)] bg-[var(--border-default)] md:grid-cols-4">
            {SOURCES.map((s) => {
              const Icon = SOURCE_ICONS[s.id]
              return (
                <li key={s.id} className="flex items-center gap-3 bg-[var(--bg-primary)] px-3 py-2.5">
                  <Icon aria-hidden className="h-4 w-4 flex-shrink-0 text-[var(--text-tertiary)]" strokeWidth={1.5} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-small font-medium text-[var(--text-primary)]">
                      {t(`future.collect.source.${s.id}.name`)}
                    </span>
                    <span className="block truncate text-caption tabular-nums text-[var(--text-tertiary)]">
                      {t(`future.collect.source.${s.id}.records`, { n: whole(s.records) })}
                    </span>
                  </span>
                  {beat >= 1 ? <Tick on /> : <Working />}
                </li>
              )
            })}
          </ul>
        </Group>
      </Reveal>

      <div className="grid gap-x-8 gap-y-7 md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        <Reveal at={1}>
          <Group label={t('future.collect.extracted')}>
            <figure
              aria-label={t('future.collect.bill.aria')}
              className="relative m-0 overflow-hidden rounded-control border border-[var(--border-default)] bg-[var(--bg-secondary)] p-4"
            >
              {beat === 1 && playing && !instant && (
                <span
                  aria-hidden
                  className="fr-scan pointer-events-none absolute inset-x-0 top-10 h-8 bg-gradient-to-b from-transparent to-[var(--color-accent-tint)] [border-bottom:1px_solid_var(--color-accent)]"
                  style={{ ['--fr-scan-travel' as string]: '150px' }}
                />
              )}
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-small font-semibold text-[var(--text-primary)]">
                    {t('future.collect.bill.title')}
                  </p>
                  <p className="mt-0.5 truncate text-caption text-[var(--text-tertiary)]">
                    {t('future.collect.bill.subtitle', {
                      base: t('future.mock.bases.east'),
                      period: `${config.year}-${String(BILL.month).padStart(2, '0')}`,
                    })}
                  </p>
                </div>
                <span className="flex-shrink-0 text-[11px] leading-4 text-[var(--text-tertiary)]">
                  {t('future.collect.bill.page')}
                </span>
              </div>
              <dl className="mt-3 space-y-px text-caption">
                {billRows.map((row, i) => {
                  const cited = row !== 'tariff'
                  return (
                    <div key={row} className="relative flex items-baseline justify-between gap-3 px-1.5 py-1">
                      {cited && (
                        <motion.span
                          aria-hidden
                          className="absolute inset-0 rounded-[3px] bg-[var(--color-accent-tint)] [box-shadow:inset_2px_0_0_var(--color-accent)]"
                          initial={false}
                          animate={{ clipPath: beat >= 1 ? 'inset(0 0% 0 0)' : 'inset(0 100% 0 0)' }}
                          transition={
                            instant
                              ? { duration: 0 }
                              : { duration: 0.45, ease: EASE, delay: beat >= 1 ? 0.5 + i * 0.22 : 0 }
                          }
                        />
                      )}
                      <dt className="relative whitespace-nowrap text-[var(--text-secondary)]">
                        {t(`future.collect.bill.${row}`)}
                      </dt>
                      <dd className="relative text-right font-mono tabular-nums text-[var(--text-primary)]">
                        {billValue[row]}
                      </dd>
                    </div>
                  )
                })}
              </dl>
            </figure>
          </Group>
        </Reveal>

        <div>
          <Group
            label={t('future.collect.values')}
            aside={
              <Reveal at={2}>
                <span data-testid="future-collected">
                  {t('future.collect.counter')}{' '}
                  <CountUp
                    value={totals.values}
                    format={whole}
                    active={beat >= 2}
                    seconds={1.6}
                    className="font-medium text-[var(--text-primary)]"
                  />{' '}
                  {t('future.collect.counterOf', { total: whole(totals.values) })}
                </span>
              </Reveal>
            }
          >
            <ul className="divide-y divide-[var(--border-subtle)] border-y border-[var(--border-subtle)]">
              {COLLECTED.map((row, i) => {
                const fromBill = row.id === 'electricity'
                return (
                  <li key={row.id}>
                    <Reveal
                      at={fromBill ? 1 : 2}
                      delay={fromBill ? 1.5 : i * 0.09}
                      className="flex min-h-10 items-center gap-3 py-1.5 text-small"
                    >
                      <span className="min-w-0 flex-1 truncate text-[var(--text-primary)]">
                        {t(`future.collect.metric.${row.id}`)}
                      </span>
                      <span className="hidden flex-shrink-0 items-center gap-1 text-caption text-[var(--text-tertiary)] sm:inline-flex">
                        {fromBill && <Paperclip aria-hidden className="h-3 w-3" />}
                        {fromBill
                          ? t('future.collect.evidence')
                          : t('future.collect.from', { source: t(`future.collect.source.${row.source}.name`) })}
                      </span>
                      <span className="w-[112px] flex-shrink-0 text-right font-medium tabular-nums text-[var(--text-primary)]">
                        {f.number(row.value, { precision: row.precision ?? 0 })}
                        {row.unit && <span className="ml-1 font-normal text-[var(--text-tertiary)]">{row.unit}</span>}
                      </span>
                    </Reveal>
                  </li>
                )
              })}
            </ul>
          </Group>
        </div>
      </div>

      <Reveal at={3}>
        <div
          data-testid="future-anomaly"
          className="rounded-control border border-[var(--status-warning-line)] bg-[var(--status-warning-soft)] p-4"
        >
          <div className="grid gap-x-8 gap-y-4 md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
            <div>
              <p className="flex items-center gap-1.5 text-caption font-medium text-[var(--status-warning)]">
                <AlertTriangle aria-hidden className="h-3.5 w-3.5" strokeWidth={2} />
                {t('future.collect.anomaly.title')}
              </p>
              <p className="mt-1.5 text-small font-medium text-[var(--text-primary)]">
                {t('future.collect.anomaly.headline', { base: north, pct: one(anomalyJumpPct), prev: config.year - 1 })}
              </p>
              <p className="mt-0.5 text-small text-[var(--text-secondary)]">
                {t('future.collect.anomaly.detail', {
                  reported: one(ANOMALY.reported),
                  previous: one(ANOMALY.previous),
                })}
              </p>
              <MonthlyBars
                shown={beat >= 3}
                corrected={beat >= 5}
                instant={instant}
                label={t('future.collect.anomaly.chartAria')}
              />
            </div>
            <div className="space-y-3 text-small">
              <div>
                <p className="text-caption font-medium text-[var(--text-primary)]">
                  {t('future.collect.anomaly.cause')}
                </p>
                <p className="mt-0.5 text-[var(--text-secondary)]">
                  {t('future.collect.anomaly.causeBody', { months: ANOMALY.months })}
                </p>
              </div>
              <Reveal at={4}>
                <p className="text-caption font-medium text-[var(--text-primary)]">{t('future.collect.anomaly.fix')}</p>
                <p className="mt-0.5 text-[var(--text-secondary)]">
                  {t('future.collect.anomaly.fixBody', {
                    duplicate: one(ANOMALY.duplicate),
                    corrected: one(anomalyCorrected),
                    pct: f.number(anomalyCorrectedPct, { precision: 1, signed: true }),
                  })}
                </p>
                <p
                  className="mt-2.5 flex items-center gap-2 text-caption text-[var(--text-secondary)]"
                  data-testid="future-anomaly-status"
                >
                  {beat >= 5 ? <Tick on /> : <Working />}
                  {beat >= 5
                    ? t('future.collect.anomaly.confirmed', { name: t('future.mock.people.he.name') })
                    : t('future.collect.anomaly.pending')}
                </p>
              </Reveal>
            </div>
          </div>
        </div>
      </Reveal>
    </div>
  )
}

const BAR_MAX = Math.max(...ANOMALY.monthly)
const DUPLICATE_PER_MONTH = ANOMALY.duplicate / ANOMALY.months

/**
 * Twelve monthly readings. The last five carry the duplicated meter: its share
 * sits on top in the warning colour and fades to an outline once the fix is confirmed.
 */
function MonthlyBars({
  shown,
  corrected,
  instant,
  label,
}: {
  shown: boolean
  corrected: boolean
  instant: boolean
  label: string
}) {
  const first = ANOMALY.monthly.length - ANOMALY.months
  return (
    <div role="img" aria-label={label} className="mt-3 flex h-14 items-end gap-1">
      {ANOMALY.monthly.map((v, i) => {
        const extra = i >= first ? DUPLICATE_PER_MONTH : 0
        return (
          <motion.span
            key={i}
            className="flex w-full max-w-[18px] origin-bottom flex-col justify-end"
            style={{ height: `${(v / BAR_MAX) * 100}%` }}
            initial={false}
            animate={{ transform: `scaleY(${shown ? 1 : 0})` }}
            transition={instant ? { duration: 0 } : { duration: 0.5, ease: EASE, delay: shown ? i * 0.03 : 0 }}
          >
            {extra > 0 && (
              <span
                className={`rounded-t-[2px] border border-b-0 border-[var(--status-warning)] transition-[background-color,opacity] duration-base ease-out ${
                  corrected ? 'bg-transparent opacity-60' : 'bg-[var(--status-warning)]'
                }`}
                style={{ height: `${(extra / v) * 100}%` }}
              />
            )}
            <span className={`flex-1 bg-[var(--text-tertiary)] ${extra > 0 ? '' : 'rounded-t-[2px]'}`} />
          </motion.span>
        )
      })}
    </div>
  )
}
