import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { EmissionFactorRow } from '../../calculators/scope3'
import { useFmt } from '../../lib/fmt'
import { Badge } from '../../ui'
import { Callout } from './CalcForm'
import { FactorSourceBadge } from './FactorSourceBadge'
import { dataYear, factorActivityLabel, regionLabel } from './factorMeta'
import { localizeNote, type BuiltInFactor } from './breakdown'

/**
 * Where a calculated figure's emission factor came from — shown under a
 * calculator result (ResultLedger children). A library factor names its
 * value, activity, publisher, region and data year; a factor built into the
 * method names its kind, value and basis. The illustrative fallback factor
 * is called out as unusable for reporting.
 */

/** `source` of the illustrative factor a method falls back to when the library has none. */
export const FALLBACK_SOURCE = 'illustrative-fallback'

type ProvenanceRow = { label: string; value: ReactNode }

function ProvenanceList({ rows }: { rows: ProvenanceRow[] }) {
  const { t } = useTranslation()
  return (
    <div className="border-t border-[var(--border-subtle)]">
      <h3 className="px-5 pt-3.5 pb-1 text-caption font-medium text-[var(--text-tertiary)]">
        {t('scope3.provenance.title')}
      </h3>
      <dl className="divide-y divide-[var(--border-subtle)]">
        {rows.map((r) => (
          <div key={r.label} className="flex items-center justify-between gap-4 px-5 py-2.5">
            <dt className="text-caption text-[var(--text-tertiary)] min-w-0 flex-shrink-0">{r.label}</dt>
            <dd className="text-small text-right tabular-nums text-[var(--text-secondary)] min-w-0">{r.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

/** A factor from the org's emission-factor library: value, activity, publisher, region, year. */
export function LibraryFactorProvenance({ ef }: { ef: EmissionFactorRow }) {
  const { t } = useTranslation()
  const f = useFmt()
  if (ef.source === FALLBACK_SOURCE) {
    return (
      <div className="border-t border-[var(--border-subtle)] px-5 py-4">
        <Callout tone="danger" title={t('scope3.page.placeholderTitle')}>
          {t('scope3.page.placeholderBody')}
        </Callout>
      </div>
    )
  }
  const year = dataYear({ source_version: ef.source_version })
  const rows: ProvenanceRow[] = [
    {
      label: t('scope3.provenance.factor'),
      value: (
        <span className="font-semibold text-[var(--text-primary)]">{f.exact(ef.co2e_per_unit, ef.unit ?? null)}</span>
      ),
    },
  ]
  if (ef.fuel_or_activity)
    rows.push({ label: t('scope3.provenance.activity'), value: factorActivityLabel(t, ef.fuel_or_activity) })
  if (ef.source)
    rows.push({
      label: t('scope3.provenance.source'),
      value: <FactorSourceBadge source={ef.source} version={ef.source_version} />,
    })
  if (ef.region) rows.push({ label: t('scope3.page.region'), value: regionLabel(t, ef.region) })
  if (year) rows.push({ label: t('scope3.provenance.year'), value: year })
  return <ProvenanceList rows={rows} />
}

/** A factor built into the method (reference factor set), with its basis note. */
export function BuiltInFactorProvenance({ factor, note }: { factor: BuiltInFactor; note: string | undefined }) {
  const { t } = useTranslation()
  const f = useFmt()
  const rows: ProvenanceRow[] = [
    {
      label: t(`scope3.factorKind.${factor.kind}`),
      value: (
        <span className="font-semibold text-[var(--text-primary)] whitespace-nowrap">
          {f.number(factor.value, { maxFraction: 4 })}{' '}
          <span className="font-normal text-[var(--text-tertiary)]">{factor.unit}</span>
        </span>
      ),
    },
    {
      label: t('scope3.provenance.source'),
      value: (
        <Badge variant="gray" size="sm">
          {t('scope3.provenance.builtIn')}
        </Badge>
      ),
    },
  ]
  if (note)
    rows.push({
      label: t('scope3.provenance.basis'),
      value: <span className="text-caption">{localizeNote(t, note)}</span>,
    })
  return <ProvenanceList rows={rows} />
}
