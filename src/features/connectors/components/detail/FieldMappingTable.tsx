import { useTranslation } from 'react-i18next'
import { ArrowRight } from 'lucide-react'
import { Table, TableFrame, Td, Th } from '../../../../ui'

/** How the provider's fields land in Nexus activity data. */
export default function FieldMappingTable({
  mappings,
}: {
  mappings: Array<{ source: string; target: string; notes?: string }>
}) {
  const { t } = useTranslation()
  return (
    <TableFrame>
      <Table>
        <thead>
          <tr>
            <Th>{t('connectorsPage.mappings.source')}</Th>
            <Th className="w-8">
              <span className="sr-only">{t('connectorsPage.csv.mapsTo')}</span>
            </Th>
            <Th>{t('connectorsPage.mappings.target')}</Th>
            <Th>{t('connectorsPage.mappings.notes')}</Th>
          </tr>
        </thead>
        <tbody>
          {mappings.map((m) => (
            <tr key={`${m.source}-${m.target}`}>
              <Td className="font-mono text-caption">{m.source}</Td>
              <Td muted>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden />
              </Td>
              <Td className="whitespace-nowrap font-mono text-caption">{m.target}</Td>
              <Td muted className="text-caption">
                {m.notes ?? '—'}
              </Td>
            </tr>
          ))}
        </tbody>
      </Table>
    </TableFrame>
  )
}
