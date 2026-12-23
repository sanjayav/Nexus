import { useCallback, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ArrowUpRight } from 'lucide-react'
import { Check, IconButton, Table, Td, Th, Tooltip, Tr, StatusPill } from '../../../ui'
import { itemLabel } from '../../../lib/itemLabel'
import { useFmt } from '../../../lib/fmt'
import { localizeUnit } from '../../../calculators/labels'
import type { AssignmentStatus, QuestionAssignment } from '../api'
import { CellReference } from './CellReference'
import StatusMenu from './StatusMenu'
import { isEditable, isNumericRow } from './model'
import type { FormulaEngineState } from './useFormulaEngine'
import type { RowSave } from './useSheetWrites'

interface Props {
  rows: readonly QuestionAssignment[]
  entityName: (id: string) => string
  selected: ReadonlySet<string>
  onSelect: (ids: string[], checked: boolean) => void
  activeId: string | null
  onActivate: (id: string) => void
  engine: FormulaEngineState
  saves: ReadonlyMap<string, RowSave>
  onCommit: (a: QuestionAssignment, raw: string) => void
  onMove: (a: QuestionAssignment, to: AssignmentStatus) => void
}

/** The grid: one row per assignment, the value column is spreadsheet column D. */
export default function SheetGrid({
  rows,
  entityName,
  selected,
  onSelect,
  activeId,
  onActivate,
  engine,
  saves,
  onCommit,
  onMove,
}: Props) {
  const { t, i18n } = useTranslation()
  const f = useFmt()
  const navigate = useNavigate()
  const wrapRef = useRef<HTMLDivElement>(null)
  const allSelected = rows.length > 0 && rows.every((r) => selected.has(r.id))
  const someSelected = !allSelected && rows.some((r) => selected.has(r.id))

  const focusRow = useCallback((row: number) => {
    const el = wrapRef.current?.querySelector<HTMLElement>(`[data-cell="value"][data-row="${row}"]`)
    el?.focus()
  }, [])
  const format = useCallback((n: number) => f.number(n, { maxFraction: 4 }), [f])
  const open = (a: QuestionAssignment) => {
    void navigate(`/data/entry/${encodeURIComponent(a.questionId)}?assignment=${encodeURIComponent(a.id)}`)
  }

  return (
    <div ref={wrapRef}>
      <Table className="min-w-[1000px]">
        <thead>
          <tr>
            <Th sticky className="w-10 !pl-4">
              <Check
                variant="bare"
                label={t('dataEntry.sheet.selectAll')}
                checked={allSelected}
                indeterminate={someSelected}
                onChange={(on) => {
                  onSelect(
                    rows.map((r) => r.id),
                    on,
                  )
                }}
              />
            </Th>
            <Th sticky className="w-[96px]">
              {t('dataEntry.sheet.col.code')}
            </Th>
            <Th sticky className="w-full">
              {t('dataEntry.sheet.col.disclosure')}
            </Th>
            <Th sticky className="w-[104px]">
              {t('dataEntry.entry.unit')}
            </Th>
            <Th sticky numeric className="w-[160px]">
              <span className="inline-flex items-center gap-1.5">
                {t('dataEntry.sheet.col.value')}
                <span
                  className="rounded-[var(--radius-xs)] bg-[var(--bg-tertiary)] px-1 font-mono text-micro text-[var(--text-tertiary)]"
                  aria-hidden
                >
                  D
                </span>
              </span>
            </Th>
            <Th sticky className="w-[150px]">
              {t('common.status')}
            </Th>
            <Th sticky className="w-[200px]">
              {t('dataEntry.page.entity')}
            </Th>
            <Th sticky numeric className="w-[104px]">
              {t('dataEntry.sheet.col.updated')}
            </Th>
            <Th sticky className="w-12 !pr-4">
              <span className="sr-only">{t('dataEntry.sheet.col.open')}</span>
            </Th>
          </tr>
        </thead>
        <tbody>
          {rows.map((a, i) => {
            const { raw, computed } = engine.cellOf(a)
            // Codes repeat (305-2 location- and market-based), so names carry the wording too.
            const name = `${a.gri_code} ${itemLabel(a, i18n.language)}`
            const label = t('dataEntry.sheet.valueFor', { code: name })
            const isSel = selected.has(a.id)
            return (
              <Tr key={a.id} selected={isSel} data-row-id={a.id} className="group">
                <Td className="!pl-4">
                  <Check
                    variant="bare"
                    label={t('dataEntry.sheet.selectRow', { code: name })}
                    checked={isSel}
                    onChange={(on) => {
                      onSelect([a.id], on)
                    }}
                  />
                </Td>
                <Td muted className="whitespace-nowrap font-mono text-caption">
                  {a.gri_code}
                </Td>
                <Td className="w-full max-w-0">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="truncate font-medium text-[var(--text-primary)]">
                      {itemLabel(a, i18n.language)}
                    </span>
                    {a.is_overdue && <StatusPill status="overdue" size="sm" />}
                  </div>
                </Td>
                <Td muted className="max-w-[104px] truncate whitespace-nowrap">
                  {a.unit ? f.unit(localizeUnit(t, a.unit)) : '—'}
                </Td>
                <Td numeric className="!py-1">
                  {isNumericRow(a) ? (
                    <CellReference
                      row={i}
                      rawText={raw}
                      computed={computed}
                      isActive={activeId === a.id}
                      editable={isEditable(a)}
                      save={saves.get(a.id)}
                      format={format}
                      label={label}
                      onActivate={() => {
                        onActivate(a.id)
                      }}
                      onCommit={(text) => {
                        onCommit(a, text)
                      }}
                      onMove={(delta) => {
                        focusRow(i + delta)
                      }}
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        open(a)
                      }}
                      className="h-7 px-2 text-small text-[var(--color-accent)] hover:underline underline-offset-2"
                    >
                      {t(`dataEntry.sheet.answerType.${a.response_type ?? 'numeric'}`)}
                    </button>
                  )}
                </Td>
                <Td>
                  <StatusMenu
                    assignment={a}
                    name={name}
                    onMove={onMove}
                    openUp={rows.length > 5 && i >= rows.length - 3}
                  />
                </Td>
                <Td muted className="max-w-[200px] truncate">
                  {entityName(a.entityId) || '—'}
                </Td>
                <Td numeric muted className="whitespace-nowrap">
                  {a.last_updated ? f.tableDate(a.last_updated) : '—'}
                </Td>
                <Td className="!pr-4 text-right">
                  <Tooltip content={t('dataEntry.sheet.openEntry')}>
                    <IconButton
                      label={t('dataEntry.sheet.openEntryFor', { code: name })}
                      icon={<ArrowUpRight aria-hidden />}
                      reveal="dim"
                      onClick={() => {
                        open(a)
                      }}
                    />
                  </Tooltip>
                </Td>
              </Tr>
            )
          })}
        </tbody>
      </Table>
    </div>
  )
}
