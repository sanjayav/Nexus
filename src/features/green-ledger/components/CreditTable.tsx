import { AnimatePresence, motion } from 'framer-motion'
import { useTranslation } from 'react-i18next'
import { Stamp, Trash2 } from 'lucide-react'
import { Badge, RowActions, StatusPill, Table, Td, Th, type MenuEntry } from '../../../ui'
import { rowMotion } from '../../../ui/tableMotion'
import { useFmt } from '../../../lib/fmt'
import type { CarbonCredit } from '../api'

interface Props {
  rows: CarbonCredit[]
  canEdit: boolean
  onEdit: (row: CarbonCredit) => void
  onRetire: (row: CarbonCredit) => void
  onDelete: (row: CarbonCredit) => void
}

/** Carbon credits held or retired for the year. Only retired credits count toward the disclosure. */
export default function CreditTable({ rows, canEdit, onEdit, onRetire, onDelete }: Props) {
  const { t } = useTranslation()
  const f = useFmt()
  return (
    <Table className="min-w-[820px]">
      <thead>
        <tr>
          <Th sticky>{t('greenLedger.cols.project')}</Th>
          <Th sticky>{t('greenLedger.cols.standard')}</Th>
          <Th sticky>{t('greenLedger.cols.vintage')}</Th>
          <Th sticky>{t('greenLedger.cols.status')}</Th>
          <Th sticky numeric>
            {t('greenLedger.cols.tco2e')}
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
            const label = r.registry_id ?? r.project_name ?? t(`greenLedger.standards.${r.standard}`)
            const items: MenuEntry[] = [
              ...(!r.retired
                ? [
                    {
                      id: 'retire',
                      label: t('greenLedger.retire.action'),
                      icon: <Stamp className="h-4 w-4" />,
                      onSelect: () => onRetire(r),
                    },
                    { id: 'sep', separator: true as const },
                  ]
                : []),
              {
                id: 'delete',
                label: t('greenLedger.delete.action'),
                icon: <Trash2 className="h-4 w-4" />,
                danger: true,
                onSelect: () => onDelete(r),
              },
            ]
            return (
              <motion.tr key={r.id} {...rowMotion} className="group">
                <Td>
                  <div className="max-w-[300px] truncate font-medium text-[var(--text-primary)]">
                    {r.project_name ?? '—'}
                  </div>
                  {r.registry_id && (
                    <div className="whitespace-nowrap font-mono text-caption text-[var(--text-tertiary)]">
                      {r.registry_id}
                    </div>
                  )}
                </Td>
                <Td>
                  <Badge variant="outline">{t(`greenLedger.standards.${r.standard}`)}</Badge>
                </Td>
                <Td className="whitespace-nowrap tabular-nums">{r.vintage ?? '—'}</Td>
                <Td className="whitespace-nowrap">
                  {r.retired ? (
                    <span className="inline-flex items-center gap-2">
                      <StatusPill tone="success">{t('greenLedger.retired')}</StatusPill>
                      {r.retired_on && (
                        <span className="text-caption text-[var(--text-tertiary)]">
                          {f.date(r.retired_on, { style: 'medium' })}
                        </span>
                      )}
                    </span>
                  ) : (
                    <StatusPill tone="neutral">{t('greenLedger.held')}</StatusPill>
                  )}
                </Td>
                <Td numeric className="font-medium text-[var(--text-primary)]">
                  {f.number(r.tco2e, { maxFraction: 1 })}
                </Td>
                {canEdit && (
                  <Td>
                    <RowActions
                      menuLabel={t('greenLedger.moreActions', { label })}
                      edit={{ label: t('greenLedger.editRow', { label }), onClick: () => onEdit(r) }}
                      items={items}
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
