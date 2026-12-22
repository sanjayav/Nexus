import { Link } from 'react-router-dom'
import { motion, useReducedMotion } from 'framer-motion'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, ArrowRight } from 'lucide-react'
import { NumberTicker } from '../../../ui'
import { dur, ease } from '../../../ui/motion'
import { useFmt } from '../../../lib/fmt'
import type { GreenLedgerTotals } from '../api'

/**
 * The page's lead: how much of the year's purchased electricity is covered by
 * certified green power, and the market-based Scope 2 arithmetic behind it.
 * Every figure comes from the server totals (server/ledger/greenLedger.ts).
 */
export default function Scope2Hero({ totals, year }: { totals: GreenLedgerTotals; year: number }) {
  const { t } = useTranslation()
  const f = useFmt()
  const reduce = useReducedMotion()
  const s2 = totals.market_based_scope2
  const purchased = s2.purchased_mwh
  const applied = s2.applied_certified_mwh
  const coverage = purchased && purchased > 0 ? Math.min(100, (applied / purchased) * 100) : null
  const overClaim = purchased != null && s2.certified_mwh > purchased
  const mwh = (n: number | null | undefined) => f.number(n, { maxFraction: 0 })

  return (
    <section
      aria-labelledby="scope2-hero"
      className="surface-paper grid overflow-hidden lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]"
    >
      <div className="flex flex-col p-6 lg:p-8">
        <h2 id="scope2-hero" className="text-small font-medium text-[var(--text-secondary)]">
          {t('greenLedger.hero.label', { year })}
        </h2>
        {coverage == null ? (
          <div className="mt-3 max-w-[52ch]">
            <p className="type-h2 text-[var(--text-primary)]">{t('greenLedger.scope2.noElectricityTitle')}</p>
            <p className="mt-2 text-body text-[var(--text-secondary)]">{t('greenLedger.scope2.noElectricityBody')}</p>
            <Link
              to="/data/spreadsheet"
              className="mt-4 inline-flex items-center gap-1.5 text-small font-medium text-[var(--color-brand)] underline-offset-2 hover:underline"
            >
              {t('greenLedger.scope2.addElectricity')} <ArrowRight className="h-3.5 w-3.5" aria-hidden />
            </Link>
          </div>
        ) : (
          <>
            <p className="mt-2 flex items-baseline gap-1.5 text-[var(--text-primary)]">
              <span className="type-display type-figure">
                <NumberTicker value={coverage} format="number" precision={1} />
              </span>
              <span className="type-h2 text-[var(--text-tertiary)]">%</span>
            </p>
            <p className="text-lead mt-3 max-w-[56ch] text-[var(--text-secondary)]">
              {t('greenLedger.hero.sentence', { certified: mwh(applied), purchased: mwh(purchased), year })}
            </p>
            <div className="mt-6">
              <div
                className="flex h-2.5 overflow-hidden rounded-full bg-[var(--bg-tertiary)]"
                role="img"
                aria-label={t('greenLedger.scope2.barAria', { certified: mwh(applied), purchased: mwh(purchased) })}
              >
                <motion.div
                  className="h-full rounded-full bg-[var(--chart-s2)]"
                  initial={reduce ? false : { width: '0%' }}
                  animate={{ width: `${coverage}%` }}
                  transition={{ duration: dur.base, ease: ease.out, delay: 0.1 }}
                />
              </div>
              <ul className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1 text-caption text-[var(--text-secondary)]">
                <li className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[var(--chart-s2)]" aria-hidden />
                  {t('greenLedger.scope2.legendCertified')}
                </li>
                <li className="inline-flex items-center gap-1.5">
                  <span
                    className="h-2 w-2 rounded-full bg-[var(--bg-tertiary)] ring-1 ring-[var(--border-strong)]"
                    aria-hidden
                  />
                  {t('greenLedger.scope2.legendResidual')}
                </li>
              </ul>
            </div>
            {overClaim && (
              <p className="mt-4 flex items-start gap-2 text-caption text-[var(--status-warning)]">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" aria-hidden />
                {t('greenLedger.scope2.overClaim', { certified: mwh(s2.certified_mwh) })}
              </p>
            )}
          </>
        )}
        <dl className="mt-8 grid max-w-[440px] grid-cols-2 gap-4 border-t border-[var(--border-subtle)] pt-5 lg:mt-auto">
          <Figure label={t('greenLedger.hero.certified')} value={mwh(totals.certificates.total_mwh)} unit="MWh" />
          <Figure label={t('greenLedger.hero.retired')} value={mwh(totals.credits.retired_tco2e)} unit="tCO₂e" />
        </dl>
      </div>

      <div className="border-t border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-6 lg:border-l lg:border-t-0 lg:p-8">
        <h3 className="type-h3 text-[var(--text-primary)]">{t('greenLedger.scope2.title')}</h3>
        <p className="mt-1 text-small text-[var(--text-secondary)]">{t('greenLedger.scope2.subtitle', { year })}</p>
        <dl className="mt-4 divide-y divide-[var(--border-subtle)] text-small">
          <CalcRow
            label={t('greenLedger.scope2.purchased')}
            value={purchased != null ? `${mwh(purchased)} MWh` : '—'}
          />
          <CalcRow label={t('greenLedger.scope2.certifiedApplied')} value={`− ${mwh(applied)} MWh`} />
          <CalcRow
            label={t('greenLedger.scope2.residual')}
            value={s2.residual_mwh != null ? `${mwh(s2.residual_mwh)} MWh` : '—'}
          />
          <CalcRow
            label={t('greenLedger.scope2.factor')}
            value={
              s2.residual_factor_kg_per_kwh != null
                ? `× ${f.number(s2.residual_factor_kg_per_kwh, { maxFraction: 4 })} kgCO₂/kWh`
                : t('greenLedger.scope2.factorMissing')
            }
            muted={s2.residual_factor_kg_per_kwh == null}
          />
          <CalcRow
            strong
            label={t('greenLedger.scope2.result')}
            value={s2.market_based_tco2e != null ? `${f.number(s2.market_based_tco2e, { maxFraction: 1 })} tCO₂e` : '—'}
          />
        </dl>
        <p className="mt-4 text-caption text-[var(--text-tertiary)]">{t('greenLedger.scope2.method')}</p>
      </div>
    </section>
  )
}

function Figure({ label, value, unit }: { label: string; value: string; unit: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-caption text-[var(--text-tertiary)]">{label}</dt>
      <dd className="mt-1 whitespace-nowrap text-[var(--text-primary)]">
        <span className="type-h2 type-figure">{value}</span>
        <span className="ml-1 text-caption text-[var(--text-tertiary)]">{unit}</span>
      </dd>
    </div>
  )
}

function CalcRow({
  label,
  value,
  strong = false,
  muted = false,
}: {
  label: string
  value: string
  strong?: boolean
  muted?: boolean
}) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2.5">
      <dt className={strong ? 'font-medium text-[var(--text-primary)]' : 'text-[var(--text-secondary)]'}>{label}</dt>
      <dd
        className={`whitespace-nowrap tabular-nums ${strong ? 'type-h3 text-[var(--text-primary)]' : muted ? 'text-[var(--text-tertiary)]' : 'text-[var(--text-primary)]'}`}
      >
        {value}
      </dd>
    </div>
  )
}
