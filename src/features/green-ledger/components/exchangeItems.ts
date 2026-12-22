import { useTranslation } from 'react-i18next'
import type { StatLedgerItem } from '../../../ui'
import type { GreenLedgerTotals } from '../api'

/**
 * The exchange climate disclosure figures (SSE / SZSE / BSE sustainability
 * report, climate change topic) as one ledger row, in the order the topic
 * lists them.
 */
export function useExchangeItems(totals: GreenLedgerTotals | undefined): StatLedgerItem[] {
  const { t } = useTranslation()
  const cn = totals?.cn_sse_climate
  return [
    {
      id: 'credits',
      label: t('greenLedger.exchange.short.creditsRetired'),
      value: cn?.carbon_credits_retired_tco2e ?? 0,
      unit: 'tCO₂e',
      format: 'integer',
      tone: 'success',
    },
    {
      id: 'ccer',
      label: t('greenLedger.exchange.short.ccerRetired'),
      value: cn?.ccer_retired_tco2e ?? 0,
      unit: 'tCO₂e',
      format: 'integer',
      tone: 'neutral',
    },
    {
      id: 'gec',
      label: t('greenLedger.exchange.short.gec'),
      value: cn?.green_certificate_mwh ?? 0,
      unit: 'MWh',
      format: 'integer',
      tone: 'brand',
    },
    {
      id: 'trade',
      label: t('greenLedger.exchange.short.trade'),
      value: cn?.green_power_trade_mwh ?? 0,
      unit: 'MWh',
      format: 'integer',
      tone: 'brand',
    },
    {
      id: 'share',
      label: t('greenLedger.exchange.short.share'),
      value: cn?.renewable_share_pct ?? t('greenLedger.kpi.notAvailable'),
      unit: cn?.renewable_share_pct != null ? '%' : undefined,
      format: 'number',
      precision: 1,
      tone: 'info',
    },
  ]
}
