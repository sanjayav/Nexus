import { AnimatePresence, motion } from 'framer-motion'
import { useTranslation } from 'react-i18next'
import { Trash2 } from 'lucide-react'
import { RowActions, Table, Td, Th } from '../../../ui'
import { rowMotion } from '../../../ui/tableMotion'
import { useFmt } from '../../../lib/fmt'
import type { GreenCertificate } from '../api'

interface Props {
  rows: GreenCertificate[]
  canEdit: boolean
  onEdit: (row: GreenCertificate) => void
  onDelete: (row: GreenCertificate) => void
}

/** Energy attribute certificates for the year (绿证, green power trades, I-RECs, PPAs). */
export default function CertificateTable({ rows, canEdit, onEdit, onDelete }: Props) {
  const { t } = useTranslation()
  const f = useFmt()
  return (
    <Table className="min-w-[760px]">
      <thead>
        <tr>
          <Th sticky>{t('greenLedger.cols.instrument')}</Th>
          <Th sticky>{t('greenLedger.cols.certificate')}</Th>
          <Th sticky>{t('greenLedger.cols.period')}</Th>
          <Th sticky>{t('greenLedger.cols.source')}</Th>
          <Th sticky numeric>
            {t('greenLedger.cols.mwh')}
          </Th>
          {canEdit && (
            <Th sticky className="w-[88px]">
              <span className="sr-only">{t('greenLedger.cols.actions')}</span>
            </Th>
          )}
        </tr>
      </thead>
      <tbody>
        <AnimatePresence initial={false}>
          {rows.map((r) => {
            const label = r.certificate_id ?? t(`greenLedger.instrumentsShort.${r.instrument_type}`)
            return (
              <motion.tr key={r.id} {...rowMotion} className="group">
                <Td>
                  <div className="whitespace-nowrap font-medium text-[var(--text-primary)]">
                    {t(`greenLedger.instruments.${r.instrument_type}`)}
                  </div>
                  {r.supplier && (
                    <div className="max-w-[240px] truncate text-caption text-[var(--text-tertiary)]">{r.supplier}</div>
                  )}
                </Td>
                <Td className="whitespace-nowrap font-mono text-caption">
                  {r.certificate_id ?? <span className="text-[var(--text-quaternary)]">—</span>}
                </Td>
                <Td className="whitespace-nowrap">
                  {t('greenLedger.periodRange', {
                    from: f.date(r.period_start, { style: 'medium' }),
                    to: f.date(r.period_end, { style: 'medium' }),
                  })}
                </Td>
                <Td muted className="whitespace-nowrap">
                  {[
                    r.energy_source
                      ? t(`greenLedger.sources.${r.energy_source}`, { defaultValue: r.energy_source })
                      : null,
                    r.province,
                  ]
                    .filter(Boolean)
                    .join(' · ') || '—'}
                </Td>
                <Td numeric className="font-medium text-[var(--text-primary)]">
                  {f.number(r.mwh, { maxFraction: 1 })}
                </Td>
                {canEdit && (
                  <Td>
                    <RowActions
                      menuLabel={t('greenLedger.moreActions', { label })}
                      edit={{ label: t('greenLedger.editRow', { label }), onClick: () => onEdit(r) }}
                      items={[
                        {
                          id: 'delete',
                          label: t('greenLedger.delete.action'),
                          icon: <Trash2 className="h-4 w-4" />,
                          danger: true,
                          onSelect: () => onDelete(r),
                        },
                      ]}
                    />
                  </Td>
                )}
              </motion.tr>
            )
          })}
        </AnimatePresence>
      </tbody>
    </Table>
  )
}
