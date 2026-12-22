import { useTranslation } from 'react-i18next'
import { motion, useReducedMotion } from 'framer-motion'
import { Copy } from 'lucide-react'
import { Button, DeltaChip, DetailList, notify, SideSheet } from '../../../ui'
import { barGrow, staggerDelay } from '../../../ui/motion'
import { useFmt } from '../../../lib/fmt'
import { GWP_SETS, ar5ToAr6Change, gwpValue, type GwpRecord, type GwpSet } from './data'
import type { GwpLabels } from './labels'

/** One gas: the value in use, the three published sets side by side, and its reference data. */
export default function GwpDetailSheet({
  gas,
  open,
  set,
  labels,
  onClose,
}: {
  /** Kept after closing so the sheet animates out with its content. */
  gas: GwpRecord | null
  open: boolean
  set: GwpSet
  labels: GwpLabels
  onClose: () => void
}) {
  const { t } = useTranslation()
  const f = useFmt()
  const reduce = useReducedMotion()
  if (!gas) return null

  const value = gwpValue(gas, set)
  const change = ar5ToAr6Change(gas)
  const max = Math.max(...GWP_SETS.map((s) => gwpValue(gas, s)), 0)
  const notes = labels.notes(gas)

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(String(value))
      notify.success(
        t('gwp.copied', {
          name: labels.gas(gas),
          value: f.number(value, { maxFraction: 3 }),
          horizon: labels.set(set),
        }),
      )
    } catch {
      notify.error(t('gwp.copyFailed'))
    }
  }

  return (
    <SideSheet
      open={open}
      onClose={onClose}
      width={500}
      title={labels.gas(gas)}
      description={`${gas.formula} · ${labels.category(gas.category)}`}
      footer={
        <div className="flex w-full justify-end">
          <Button variant="secondary" size="sm" icon={<Copy className="h-4 w-4" />} onClick={() => void copy()}>
            {t('gwp.copyGwp')}
          </Button>
        </div>
      }
    >
      <div className="space-y-7">
        <div>
          <div className="text-caption text-[var(--text-tertiary)]">{labels.set(set)}</div>
          <div className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="type-h1 type-figure text-[var(--text-primary)]">
              {f.number(value, { maxFraction: 3 })}
            </span>
            <span className="text-small text-[var(--text-secondary)]">{t('gwp.detail.timesCo2')}</span>
          </div>
        </div>

        <section aria-labelledby="gwp-sets">
          <div className="mb-3 flex items-baseline justify-between gap-3">
            <h3 id="gwp-sets" className="type-h3 text-[var(--text-primary)]">
              {t('gwp.detail.sets')}
            </h3>
            {change !== null && (
              <span className="inline-flex items-center gap-1.5 text-caption text-[var(--text-tertiary)]">
                {t('gwp.ar5ToAr6Change')}
                <DeltaChip delta={{ value: change, percent: true, goodWhen: 'neutral' }} />
              </span>
            )}
          </div>
          <ul className="space-y-3">
            {GWP_SETS.map((s, i) => {
              const v = gwpValue(gas, s)
              const pct = max > 0 ? (v / max) * 100 : 0
              const active = s === set
              // Two series rule: the set in use is leaf, the comparison sets grey.
              const fill = active ? 'var(--color-signal)' : 'var(--chart-8)'
              return (
                <li key={s}>
                  <div className="flex items-baseline justify-between gap-3 text-small">
                    <span
                      className={active ? 'font-medium text-[var(--text-primary)]' : 'text-[var(--text-secondary)]'}
                    >
                      {labels.set(s)}
                    </span>
                    <span className="tabular-nums text-[var(--text-primary)]">{f.number(v, { maxFraction: 3 })}</span>
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[var(--bg-tertiary)]" aria-hidden>
                    <motion.div
                      className="h-full rounded-full"
                      {...(reduce
                        ? { style: { width: `${pct}%`, background: fill } }
                        : {
                            ...barGrow(pct, staggerDelay(i)),
                            style: { ...barGrow(pct).style, width: '100%', background: fill },
                          })}
                    />
                  </div>
                </li>
              )
            })}
          </ul>
        </section>

        <section aria-labelledby="gwp-ref-data">
          <h3 id="gwp-ref-data" className="type-h3 mb-3 text-[var(--text-primary)]">
            {t('gwp.detail.reference')}
          </h3>
          <DetailList
            items={[
              { id: 'cas', label: t('gwp.table.cas'), value: labels.cas(gas), mono: true },
              { id: 'life', label: t('gwp.table.lifetime'), value: labels.lifetime(gas.lifetime) },
              { id: 'cat', label: t('gwp.table.category'), value: labels.category(gas.category) },
              { id: 'src', label: t('gwp.source'), value: gas.source },
              ...(notes ? [{ id: 'notes', label: t('gwp.notesLabel'), value: notes, wide: true }] : []),
            ]}
          />
        </section>
      </div>
    </SideSheet>
  )
}
