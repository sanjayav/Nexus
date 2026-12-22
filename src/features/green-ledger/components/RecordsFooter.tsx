import { useTranslation } from 'react-i18next'
import { useFmt } from '../../../lib/fmt'
import type { CarbonCredit, GreenCertificate } from '../api'
import type { LedgerKind } from '../queries'

/** Segment label with a quiet count, e.g. "Certificates 4". */
/** Table footer: the column total that matters for the active tab. */
export function RecordsFooter({
  tab,
  certs,
  credits,
}: {
  tab: LedgerKind
  certs: GreenCertificate[]
  credits: CarbonCredit[]
}) {
  const { t } = useTranslation()
  const f = useFmt()
  if (tab === 'eac') {
    const total = certs.reduce((s, r) => s + r.mwh, 0)
    return (
      <>
        <span>{t('greenLedger.totalRow', { count: certs.length })}</span>
        <span className="tabular-nums font-medium text-[var(--text-primary)]">
          {f.number(total, { maxFraction: 1 })} MWh
        </span>
      </>
    )
  }
  const retired = credits.filter((r) => r.retired)
  const total = retired.reduce((s, r) => s + r.tco2e, 0)
  return (
    <>
      <span>{t('greenLedger.retiredTotalRow', { count: retired.length })}</span>
      <span className="tabular-nums font-medium text-[var(--text-primary)]">
        {f.number(total, { maxFraction: 1 })} tCO₂e
      </span>
    </>
  )
}
