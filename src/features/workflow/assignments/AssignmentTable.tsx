import { useMemo, type ReactNode } from 'react'
import { AnimatePresence } from 'framer-motion'
import { useTranslation } from 'react-i18next'
import type { QuestionAssignment } from '../../../lib/api/assignments'
import type { OrgEntity } from '../../../lib/api/org'
import { useFmt } from '../../../lib/fmt'
import { Check, Table, TableFrame, Th } from '../../../ui'
import { groupByEntity } from './model'
import AssignmentRow, { type RowHandlers } from './AssignmentRow'

/** Header band height (.data-table thead th) — group rows stick right under it. */
const HEAD_H = 36

/**
 * The list view: one table, grouped by entity when no entity filter is set
 * (sticky group bands with an approval meter), selection for bulk actions.
 */
export default function AssignmentTable({
  rows,
  entityById,
  grouped,
  selected,
  handlers,
  footer,
}: {
  rows: QuestionAssignment[]
  entityById: Map<string, OrgEntity>
  grouped: boolean
  selected: Set<string>
  handlers: RowHandlers
  footer: ReactNode
}) {
  const { t, i18n } = useTranslation()
  const f = useFmt()
  const groups = useMemo(
    () => (grouped ? groupByEntity(rows, entityById, i18n.language) : [{ id: 'all', name: '', rows, approved: 0 }]),
    [rows, grouped, entityById, i18n.language],
  )
  const allIds = useMemo(() => rows.map((r) => r.id), [rows])
  const allOn = allIds.length > 0 && allIds.every((id) => selected.has(id))
  const someOn = !allOn && allIds.some((id) => selected.has(id))
  const cols = grouped ? 7 : 8

  return (
    <TableFrame maxHeight="min(72vh, 900px)" footer={footer}>
      <Table className="min-w-[880px]">
        <thead>
          <tr>
            <Th sticky className="w-10 !pr-0">
              <Check
                checked={allOn}
                indeterminate={someOn}
                label={t('assignments.table.selectAll')}
                onChange={(on) => handlers.onToggle(allIds, on)}
              />
            </Th>
            <Th sticky>{t('assignments.table.lineItem')}</Th>
            {!grouped && <Th sticky>{t('assignments.table.entity')}</Th>}
            <Th sticky>{t('assignments.table.assignee')}</Th>
            <Th sticky>{t('assignments.table.mode')}</Th>
            <Th sticky>{t('assignments.table.due')}</Th>
            <Th sticky>{t('assignments.table.status')}</Th>
            <Th sticky>
              <span className="sr-only">{t('common.actions')}</span>
            </Th>
          </tr>
        </thead>
        {groups.map((g) => {
          const ids = g.rows.map((r) => r.id)
          const gAll = ids.every((id) => selected.has(id))
          const gSome = !gAll && ids.some((id) => selected.has(id))
          const pct = g.rows.length ? (g.approved / g.rows.length) * 100 : 0
          return (
            <tbody key={g.id}>
              {grouped && (
                <tr className="hover:!bg-transparent">
                  <th
                    colSpan={cols}
                    scope="rowgroup"
                    style={{ top: HEAD_H }}
                    className="sticky z-0 border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)] py-2 pl-4 pr-4 text-left font-normal"
                  >
                    <div className="flex items-center gap-3">
                      <span className="-ml-2 -mr-1 flex w-10 flex-shrink-0 justify-center">
                        <Check
                          checked={gAll}
                          indeterminate={gSome}
                          label={t('assignments.table.selectGroup', { name: g.name })}
                          onChange={(on) => handlers.onToggle(ids, on)}
                        />
                      </span>
                      <span className="text-small font-medium text-[var(--text-primary)]">{g.name}</span>
                      <span className="text-caption text-[var(--text-tertiary)]">
                        {t('assignments.table.groupCount', { count: g.rows.length, approved: g.approved })}
                      </span>
                      <span className="ml-auto hidden text-caption tabular-nums text-[var(--text-tertiary)] sm:inline">
                        {f.percent(pct)}
                      </span>
                      <span
                        className="hidden h-1 w-20 overflow-hidden rounded-full bg-[var(--bg-tertiary)] sm:block"
                        role="meter"
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={Math.round(pct)}
                        aria-label={t('assignments.table.groupApproved', { name: g.name })}
                      >
                        <span
                          className="block h-full rounded-full bg-[var(--color-signal)]"
                          style={{ width: `${pct}%` }}
                        />
                      </span>
                    </div>
                  </th>
                </tr>
              )}
              <AnimatePresence initial={false}>
                {g.rows.map((a) => (
                  <AssignmentRow
                    key={a.id}
                    a={a}
                    entityName={grouped ? undefined : (entityById.get(a.entityId)?.name ?? '—')}
                    selected={selected.has(a.id)}
                    handlers={handlers}
                  />
                ))}
              </AnimatePresence>
            </tbody>
          )
        })}
      </Table>
    </TableFrame>
  )
}
