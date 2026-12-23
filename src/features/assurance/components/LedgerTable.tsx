import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Search } from 'lucide-react'
import { EmptyState, Input, Select, StatusPill, Table, TableFrame, TableToolbar, Td, Th, Tr } from '../../../ui'
import { useFmt } from '../../../lib/fmt'
import {
  EVENT_KINDS,
  eventTone,
  filterLedger,
  recordTone,
  shortHash,
  type EventKind,
  type LedgerFilters,
  type LedgerRow,
} from '../model'
import { useLedgerLabels } from './ledgerLabels'

const NO_FILTERS: LedgerFilters = { query: '', kind: 'all', facility: '' }

/** The ledger, newest block first: search by hash, filter by event and facility, open a block. */
export default function LedgerTable({
  rows,
  brokenAt,
  selectedId,
  onOpen,
}: {
  rows: LedgerRow[]
  brokenAt: number | null
  selectedId: string | null
  onOpen: (row: LedgerRow) => void
}) {
  const { t } = useTranslation()
  const f = useFmt()
  const label = useLedgerLabels()
  const [filters, setFilters] = useState<LedgerFilters>(NO_FILTERS)
  const set = (patch: Partial<LedgerFilters>) => setFilters((prev) => ({ ...prev, ...patch }))

  const facilities = useMemo(
    () => [...new Set(rows.map((r) => r.facility).filter((x): x is string => !!x))].sort(),
    [rows],
  )
  const kinds = useMemo(() => EVENT_KINDS.filter((k) => rows.some((r) => r.kind === k)), [rows])
  const shown = useMemo(() => filterLedger(rows, filters), [rows, filters])
  const filtered = filters.query !== '' || filters.kind !== 'all' || filters.facility !== ''

  const toolbar = (
    <TableToolbar
      search={
        <Input
          size="sm"
          type="search"
          value={filters.query}
          onChange={(e) => set({ query: e.target.value })}
          placeholder={t('blockchain.ledger.searchPlaceholder')}
          aria-label={t('blockchain.ledger.searchLabel')}
          icon={<Search className="h-3.5 w-3.5" aria-hidden />}
          className="sm:w-[280px]"
        />
      }
      filters={
        <>
          <Select
            size="sm"
            aria-label={t('blockchain.ledger.eventFilter')}
            value={filters.kind}
            onChange={(e) => set({ kind: e.target.value as EventKind | 'all' })}
            options={[
              { value: 'all', label: t('blockchain.ledger.allEvents') },
              ...kinds.map((k) => ({ value: k, label: label.event(k) })),
            ]}
          />
          {facilities.length > 1 && (
            <Select
              size="sm"
              aria-label={t('blockchain.ledger.facilityFilter')}
              value={filters.facility}
              onChange={(e) => set({ facility: e.target.value })}
              options={[
                { value: '', label: t('blockchain.ledger.allFacilities') },
                ...facilities.map((x) => ({ value: x, label: x })),
              ]}
            />
          )}
        </>
      }
      actions={
        <span className="whitespace-nowrap text-caption tabular-nums text-[var(--text-tertiary)]" aria-live="polite">
          {t('blockchain.ledger.count', {
            shown: f.number(shown.length),
            count: rows.length,
            formattedCount: f.number(rows.length),
          })}
        </span>
      }
    />
  )

  return (
    <TableFrame toolbar={toolbar} maxHeight="min(64vh, 640px)">
      {shown.length === 0 ? (
        filtered ? (
          <EmptyState
            variant="filtered"
            density="compact"
            title={t('blockchain.ledger.filteredTitle')}
            body={t('blockchain.ledger.filteredBody')}
            onClearFilters={() => setFilters(NO_FILTERS)}
          />
        ) : (
          <EmptyState
            density="compact"
            art="noData"
            title={t('blockchain.ledger.emptyTitle')}
            body={t('blockchain.ledger.emptyBody')}
          />
        )
      ) : (
        <Table className="min-w-[920px]">
          <thead>
            <tr>
              <Th sticky numeric className="w-[120px]">
                {t('blockchain.ledger.cols.block')}
              </Th>
              <Th sticky>{t('blockchain.ledger.cols.time')}</Th>
              <Th sticky>{t('blockchain.ledger.cols.event')}</Th>
              <Th sticky>{t('blockchain.ledger.cols.record')}</Th>
              <Th sticky>{t('blockchain.ledger.cols.facility')}</Th>
              <Th sticky>{t('blockchain.ledger.cols.hash')}</Th>
              <Th sticky>{t('blockchain.ledger.cols.status')}</Th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => {
              const broken = brokenAt !== null && r.block === brokenAt
              return (
                <Tr
                  key={r.id}
                  interactive
                  selected={selectedId === r.id}
                  tabIndex={0}
                  aria-label={t('blockchain.ledger.openBlock', { block: r.block })}
                  onClick={() => onOpen(r)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      onOpen(r)
                    }
                  }}
                  className={broken ? 'shadow-[inset_2px_0_0_var(--status-danger)]' : ''}
                >
                  <Td numeric className="font-mono !text-[var(--text-primary)]">
                    #{r.block}
                  </Td>
                  <Td muted className="whitespace-nowrap tabular-nums">
                    {f.tableDateTime(r.at, { seconds: true })}
                  </Td>
                  <Td>
                    <StatusPill tone={eventTone(r.kind)} dot size="sm">
                      {label.event(r.kind)}
                    </StatusPill>
                  </Td>
                  <Td className="max-w-[260px]">
                    <div className="truncate font-medium text-[var(--text-primary)]">{label.record(r.recordType)}</div>
                    {r.dataPoint && (
                      <div className="truncate text-caption text-[var(--text-tertiary)]">{r.dataPoint}</div>
                    )}
                    {broken && (
                      <div className="text-caption font-medium text-[var(--status-danger)]">
                        {t('blockchain.ledger.brokenHere')}
                      </div>
                    )}
                  </Td>
                  <Td className="max-w-[200px] truncate">
                    {r.facility ?? <span className="text-[var(--text-tertiary)]">—</span>}
                  </Td>
                  <Td className="whitespace-nowrap font-mono text-caption" title={r.dataHash}>
                    {shortHash(r.dataHash)}
                  </Td>
                  <Td>
                    <StatusPill tone={recordTone(r.status)} size="sm">
                      {label.status(r.status)}
                    </StatusPill>
                  </Td>
                </Tr>
              )
            })}
          </tbody>
        </Table>
      )}
    </TableFrame>
  )
}
