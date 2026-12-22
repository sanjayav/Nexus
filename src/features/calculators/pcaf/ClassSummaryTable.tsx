import { useTranslation } from 'react-i18next'
import { Section, StatusPill, Table, TableFrame, Td, Th, Tr } from '../../../ui'
import type { PcafPortfolioSummary } from '../api'
import { dqTone, num, useAssetClassLabel, usePcafFormat } from './format'

/** The by-asset-class roll-up as a table (also the chart's table view). */
export default function ClassSummaryTable({ rows }: { rows: PcafPortfolioSummary['by_asset_class'] }) {
  const { t } = useTranslation()
  const classLabel = useAssetClassLabel()
  const { f, money, tonnes } = usePcafFormat()
  const sorted = rows.slice().sort((a, b) => num(b.financed_total) - num(a.financed_total))
  return (
    <Section title={t('pcaf.summaryTable.title')}>
      <TableFrame>
        <Table className="min-w-[640px]">
          <thead>
            <tr>
              <Th>{t('pcaf.summaryTable.assetClass')}</Th>
              <Th numeric>{t('pcaf.summaryTable.assets')}</Th>
              <Th numeric>{t('pcaf.summaryTable.outstanding')}</Th>
              <Th numeric>{t('pcaf.summaryTable.financedEmissions')}</Th>
              <Th numeric>{t('pcaf.summaryTable.weightedDq')}</Th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((b) => (
              <Tr key={b.asset_class}>
                <Td>{classLabel(b.asset_class)}</Td>
                <Td numeric>{f.number(b.asset_count)}</Td>
                <Td numeric>{money(b.outstanding_total)}</Td>
                <Td numeric className="font-medium !text-[var(--text-primary)]">
                  {tonnes(b.financed_total)}
                </Td>
                <Td numeric>
                  <StatusPill tone={dqTone(num(b.weighted_dq))} size="sm">
                    {f.number(num(b.weighted_dq), { precision: 2 })}
                  </StatusPill>
                </Td>
              </Tr>
            ))}
          </tbody>
        </Table>
      </TableFrame>
    </Section>
  )
}
