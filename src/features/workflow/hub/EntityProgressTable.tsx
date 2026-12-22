import { useTranslation } from 'react-i18next'
import { useFmt } from '../../../lib/fmt'
import { Progress, Table, TableFrame, Td, Th, Tr } from '../../../ui'
import type { EntityProgress } from './model'

/**
 * Progress per entity, least finished first: where the cycle is stuck. Dense
 * and calm — right-aligned tabular counts, overdue and sent-back in words via
 * their columns, one progress bar per row.
 */
export default function EntityProgressTable({
  rows,
  entityName,
}: {
  rows: EntityProgress[]
  entityName: Map<string, string>
}) {
  const { t } = useTranslation()
  const f = useFmt()
  return (
    <TableFrame>
      <Table>
        <thead>
          <tr>
            <Th>{t('workflowPage.entity.name')}</Th>
            <Th numeric>{t('workflowPage.entity.assigned')}</Th>
            <Th numeric>{t('workflowPage.entity.inReview')}</Th>
            <Th numeric>{t('workflowPage.entity.returned')}</Th>
            <Th numeric>{t('workflowPage.entity.overdue')}</Th>
            <Th className="w-[30%]">{t('workflowPage.entity.approved')}</Th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const pct = r.total > 0 ? (r.approved / r.total) * 100 : 0
            const name = entityName.get(r.entityId) ?? t('workflowPage.unknownEntity')
            return (
              <Tr key={r.entityId}>
                <Td>{name}</Td>
                <Td numeric>{f.number(r.total)}</Td>
                <Td numeric muted={r.inReview === 0}>
                  {f.number(r.inReview)}
                </Td>
                <Td numeric muted={r.returned === 0}>
                  {f.number(r.returned)}
                </Td>
                <Td numeric muted={r.overdue === 0}>
                  {r.overdue > 0 ? (
                    <span className="font-medium text-[var(--status-danger)]">{f.number(r.overdue)}</span>
                  ) : (
                    f.number(r.overdue)
                  )}
                </Td>
                <Td>
                  <div className="flex items-center gap-3">
                    <Progress
                      value={pct}
                      tone={pct >= 100 ? 'success' : 'brand'}
                      size="xs"
                      label={t('workflowPage.entity.progressAria', { name, pct: Math.round(pct) })}
                      className="flex-1"
                    />
                    <span className="w-24 text-right text-caption tabular-nums text-[var(--text-secondary)] whitespace-nowrap">
                      {t('workflowPage.entity.approvedOf', {
                        approved: f.number(r.approved),
                        total: f.number(r.total),
                      })}
                    </span>
                  </div>
                </Td>
              </Tr>
            )
          })}
        </tbody>
      </Table>
    </TableFrame>
  )
}
