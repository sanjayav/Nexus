import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useFramework, getFramework } from '../../lib/frameworks'
import { useActiveReportingYear, useEntities, useMyAssignments } from '../../lib/queries'
import { errorMessage } from '../../lib/http/client'
import { downloadCsv } from '../../lib/csv'
import SaveStatus from '../../components/shared/SaveStatus'
import { Banner, Button, Kbd, PageHeader, SkeletonTable, StateBoundary, notify } from '../../ui'
import { useBulkMove } from './queries'
import {
  BULK_TARGET,
  bulkEligible,
  clearedFilters,
  csvRows,
  filterRows,
  initialFramework,
  sheetProgress,
  type BulkKind,
  type SheetFilters,
} from './spreadsheet/model'
import { useFormulaEngine } from './spreadsheet/useFormulaEngine'
import { useSheetWrites } from './spreadsheet/useSheetWrites'
import SheetSummary from './spreadsheet/SheetSummary'
import SheetToolbar from './spreadsheet/SheetToolbar'
import BulkBar from './spreadsheet/BulkBar'
import SheetGrid from './spreadsheet/SheetGrid'
import FormulaHelp from './spreadsheet/FormulaHelp'
import { FormulaBar } from './spreadsheet/FormulaBar'

/**
 * /data/spreadsheet — bulk entry for power users. Every assigned numeric
 * value is a cell (column D, so formulas like =SUM(D2:D5) work); typing
 * autosaves per row; the status pill moves a row; selected rows can be
 * submitted, approved or exported together. Single-value work with evidence
 * and discussion happens on /data/entry/:questionId (row action).
 *
 * The grid renders every row: a contributor's assignments number in the
 * tens to low hundreds. Above ~500 visible rows, virtualise the tbody.
 */
export default function DataEntrySpreadsheet() {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const { active: shellFramework } = useFramework()
  const activeYear = useActiveReportingYear()
  const mine = useMyAssignments()
  const entities = useEntities()
  const bulk = useBulkMove()

  const all = useMemo(() => mine.data ?? [], [mine.data])
  // The grid follows the shell's framework until the user picks one here.
  const [choice, setChoice] = useState<{ shell: string; filters: SheetFilters } | null>(null)
  const filters = useMemo<SheetFilters>(
    () =>
      choice?.shell === shellFramework.id
        ? choice.filters
        : { ...clearedFilters(), framework: initialFramework(all, shellFramework.id) },
    [choice, shellFramework.id, all],
  )
  const setFilters = (next: SheetFilters) => {
    setChoice({ shell: shellFramework.id, filters: next })
  }

  const rows = useMemo(() => filterRows(all, filters, i18n.language), [all, filters, i18n.language])
  const engine = useFormulaEngine(rows)
  const writes = useSheetWrites(engine)
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set())
  const [activeId, setActiveId] = useState<string | null>(null)
  const [helpOpen, setHelpOpen] = useState(false)

  const entityName = useMemo(() => {
    const byId = new Map((entities.data ?? []).map((e) => [e.id, e.name]))
    return (id: string) => byId.get(id) ?? ''
  }, [entities.data])
  const progress = useMemo(() => (mine.data ? sheetProgress(mine.data) : null), [mine.data])
  const active = activeId ? (rows.find((a) => a.id === activeId) ?? null) : null

  const select = (ids: string[], checked: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev)
      for (const id of ids) {
        if (checked) next.add(id)
        else next.delete(id)
      }
      return next
    })
  }

  const runBulk = async (kind: BulkKind) => {
    const eligible = bulkEligible(all, selected, kind)
    try {
      const r = await bulk.mutateAsync({ rows: eligible, to: BULK_TARGET[kind], total: selected.size })
      setSelected(new Set())
      const okKey = kind === 'submit' ? 'dataEntry.sheet.bulkSubmitted' : 'dataEntry.sheet.bulkApproved'
      if (r.moved > 0)
        notify.success(
          t(okKey, { count: r.moved }),
          r.skipped > 0 ? { description: t('dataEntry.sheet.bulkSkipped', { count: r.skipped }) } : undefined,
        )
      else if (r.failed === 0) notify.info(t('dataEntry.sheet.bulkNothing'))
      if (r.failed > 0) notify.error(t('dataEntry.sheet.bulkFailed', { count: r.failed }))
    } catch (e) {
      notify.error(t('dataEntry.sheet.bulkFailed', { count: eligible.length }), { description: errorMessage(e) })
    }
  }

  const exportCsv = () => {
    const picked = all.filter((a) => selected.has(a.id))
    downloadCsv(`data-entry-${new Date().toISOString().slice(0, 10)}.csv`, csvRows(picked, entityName))
  }

  const fw = getFramework(filters.framework)
  const fwName = fw ? (i18n.language.startsWith('zh') && fw.nameZh) || fw.name : t('dataEntry.sheet.crossFramework')

  return (
    <>
      <PageHeader
        title={t('dataEntry.sheet.title')}
        description={t('dataEntry.sheet.subtitle')}
        actions={<SaveStatus state={writes.state} savedAt={writes.lastSavedAt} />}
      />

      {activeYear.kind === 'none' && (
        <Banner
          tone="warning"
          className="mb-6"
          title={t('reportingYear.none.title')}
          action={
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                void navigate('/admin/periods')
              }}
            >
              {t('reportingYear.none.cta')}
            </Button>
          }
        >
          {t('reportingYear.none.inlineBody')}
        </Banner>
      )}
      {mine.isError && mine.data && (
        <Banner
          tone="warning"
          className="mb-6"
          title={t('dataEntry.sheet.loadBanner')}
          action={
            <Button size="sm" variant="secondary" onClick={() => void mine.refetch()}>
              {t('dataEntry.picker.retry')}
            </Button>
          }
        >
          {errorMessage(mine.error)}
        </Banner>
      )}

      <SheetSummary
        progress={progress}
        loading={mine.isPending}
        onStatus={(status) => {
          setFilters({ ...filters, status })
        }}
      />

      <section className="table-frame" aria-label={t('dataEntry.sheet.gridAria')}>
        <div className="border-b border-[var(--border-subtle)] px-3 py-2.5">
          <SheetToolbar filters={filters} onChange={setFilters} entities={entities.data ?? []} />
        </div>
        <BulkBar
          selected={selected.size}
          submittable={bulkEligible(all, selected, 'submit').length}
          approvable={bulkEligible(all, selected, 'approve').length}
          busy={bulk.isPending}
          onSubmit={() => void runBulk('submit')}
          onApprove={() => void runBulk('approve')}
          onExport={exportCsv}
          onClear={() => {
            setSelected(new Set())
          }}
        />
        <FormulaBar
          key={active?.id ?? 'none'}
          activeCellLabel={active ? engine.labelOf(active.id) : ''}
          activeFormula={active ? engine.cellOf(active).raw : ''}
          disabled={!active || active.canEdit !== true}
          onCommit={(raw) => {
            if (active) writes.commit(active, raw)
          }}
          onCancel={() => {
            setActiveId(null)
          }}
          onShowHelp={() => {
            setHelpOpen(true)
          }}
        />
        <StateBoundary
          loading={mine.isPending}
          error={mine.isError && !mine.data ? mine.error : null}
          hasData={mine.data !== undefined}
          onRetry={() => void mine.refetch()}
          errorState={{ title: t('dataEntry.sheet.loadFailed') }}
          empty={mine.isSuccess && rows.length === 0}
          emptyState={
            all.length === 0
              ? {
                  art: 'noData',
                  title: t('dataEntry.sheet.noAssignmentsTitle'),
                  body: t('dataEntry.sheet.noAssignmentsBody'),
                  cta: {
                    label: t('dataEntry.sheet.openTasks'),
                    onClick: () => {
                      void navigate('/my-tasks')
                    },
                  },
                }
              : {
                  variant: 'filtered',
                  title: t('dataEntry.sheet.noRows'),
                  onClearFilters: () => {
                    setFilters(clearedFilters())
                  },
                }
          }
          compact
          skeleton={
            <div className="p-4">
              <SkeletonTable rows={8} cols={7} />
            </div>
          }
        >
          <div className="max-h-[calc(100vh-300px)] min-h-[240px] overflow-auto">
            <SheetGrid
              rows={rows}
              entityName={entityName}
              selected={selected}
              onSelect={select}
              activeId={activeId}
              onActivate={setActiveId}
              engine={engine}
              saves={writes.saves}
              onCommit={writes.commit}
              onMove={writes.move}
            />
          </div>
        </StateBoundary>
        <footer className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-4 py-2.5 text-caption text-[var(--text-tertiary)]">
          <span className="tabular-nums">
            {t('dataEntry.sheet.footerCount', { framework: fwName, count: rows.length })}
            {writes.errorCount > 0 && (
              <span className="ml-2 text-[var(--status-danger)]">
                {t('dataEntry.sheet.unsaved', { count: writes.errorCount })}
              </span>
            )}
          </span>
          <span className="hidden items-center gap-3 md:inline-flex">
            <span className="inline-flex items-center gap-1">
              <Kbd>↵</Kbd>
              {t('dataEntry.sheet.keys.edit')}
            </span>
            <span className="inline-flex items-center gap-1">
              <Kbd>↑</Kbd>
              <Kbd>↓</Kbd>
              {t('dataEntry.sheet.keys.move')}
            </span>
            <span className="inline-flex items-center gap-1">
              <Kbd>Esc</Kbd>
              {t('dataEntry.sheet.keys.revert')}
            </span>
            <span className="inline-flex items-center gap-1">
              <Kbd>=</Kbd>
              {t('dataEntry.sheet.keys.formula')}
            </span>
          </span>
        </footer>
      </section>

      <FormulaHelp
        open={helpOpen}
        onClose={() => {
          setHelpOpen(false)
        }}
      />
    </>
  )
}
