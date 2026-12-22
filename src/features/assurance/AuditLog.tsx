import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronLeft, ChevronRight, Download } from 'lucide-react'
import { Button, PageHeader, SkeletonTable, StateBoundary, TableFrame, notify } from '../../ui'
import SavedViewsBar from '../../components/SavedViewsBar'
import { errorMessage } from '../../lib/http/client'
import { useFmt } from '../../lib/fmt'
import { useAuditActors, useAuditEvents, useExportAudit } from './queries'
import { EMPTY_AUDIT_FILTERS, auditFiltersActive, type AuditFilterState } from './model'
import AuditFilterBar from './components/AuditFilterBar'
import AuditEventsTable from './components/AuditEventsTable'

const PAGE_SIZE = 50

/**
 * /admin/audit — every sign-in, role, assignment and configuration event.
 * Filter in the toolbar, page through 50 at a time, export what you see as CSV.
 */
export default function AuditLog() {
  const { t, i18n } = useTranslation()
  const f = useFmt()
  const [filters, setFilters] = useState<AuditFilterState>(EMPTY_AUDIT_FILTERS)
  const [offset, setOffset] = useState(0)

  const params = useMemo(
    () => ({
      from: filters.from || undefined,
      to: filters.to || undefined,
      actorId: filters.actorId || undefined,
      actions: filters.actions.length ? filters.actions : undefined,
      resourceTypes: filters.resourceTypes.length ? filters.resourceTypes : undefined,
    }),
    [filters],
  )
  const events = useAuditEvents({ ...params, limit: PAGE_SIZE, offset })
  const actors = useAuditActors()
  const exporter = useExportAudit()

  const actionLabel = (a: string) => (i18n.exists(`auditLogPage.actions.${a}`) ? t(`auditLogPage.actions.${a}`) : null)
  const resourceLabel = (r: string) =>
    i18n.exists(`auditLogPage.resources.${r}`) ? t(`auditLogPage.resources.${r}`) : r

  const patch = (p: Partial<AuditFilterState>) => {
    setOffset(0)
    setFilters((prev) => ({ ...prev, ...p }))
  }
  const clear = () => {
    setOffset(0)
    setFilters(EMPTY_AUDIT_FILTERS)
  }

  const rows = events.data?.rows ?? []
  const total = events.data?.total ?? 0
  const active = auditFiltersActive(filters)

  const handleExport = async () => {
    try {
      await exporter.mutateAsync({ params, filename: `audit-log-${new Date().toISOString().slice(0, 10)}.csv` })
      notify.success(t('auditLogPage.exported', { count: total, formattedCount: f.number(total) }))
    } catch (e) {
      notify.error(t('auditLogPage.errors.export'), { description: errorMessage(e) })
    }
  }

  const page = Math.floor(offset / PAGE_SIZE) + 1
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const rangeStart = total === 0 ? 0 : offset + 1
  const rangeEnd = Math.min(offset + rows.length, total)
  const nothingToExport = events.isSuccess && total === 0

  return (
    <div>
      <PageHeader
        title={t('auditLogPage.title')}
        description={t('auditLogPage.description')}
        actions={
          <Button
            icon={<Download className="h-4 w-4" />}
            loading={exporter.isPending}
            onClick={() => void handleExport()}
            disabled={exporter.isPending || events.isError || nothingToExport}
            title={nothingToExport ? t('auditLogPage.exportNothing') : undefined}
          >
            {exporter.isPending ? t('auditLogPage.exporting') : t('auditLogPage.exportCsv')}
          </Button>
        }
      >
        <SavedViewsBar
          page="audit-log"
          filters={filters}
          onApply={(v: Partial<AuditFilterState>) => {
            setOffset(0)
            setFilters({
              from: typeof v.from === 'string' ? v.from : '',
              to: typeof v.to === 'string' ? v.to : '',
              actorId: typeof v.actorId === 'string' ? v.actorId : '',
              actions: Array.isArray(v.actions) ? v.actions : [],
              resourceTypes: Array.isArray(v.resourceTypes) ? v.resourceTypes : [],
            })
          }}
        />
      </PageHeader>

      <TableFrame
        maxHeight="calc(100vh - 300px)"
        toolbar={
          <AuditFilterBar
            value={filters}
            onChange={patch}
            onClear={clear}
            actors={actors.data ?? []}
            actionLabel={(a) => actionLabel(a) ?? a}
            resourceLabel={resourceLabel}
            summary={
              <span
                className="whitespace-nowrap text-caption tabular-nums text-[var(--text-tertiary)]"
                aria-live="polite"
              >
                {events.isSuccess
                  ? t('auditLogPage.filters.events', { count: total, formattedCount: f.number(total) })
                  : events.isPending
                    ? t('auditLogPage.filters.loading')
                    : null}
              </span>
            }
          />
        }
        footer={
          events.isSuccess && total > 0 ? (
            <>
              <span className="tabular-nums">
                {t('auditLogPage.pagination.range', {
                  start: f.number(rangeStart),
                  end: f.number(rangeEnd),
                  total: f.number(total),
                })}
                <span className="hidden sm:inline">
                  {' '}
                  · {t('auditLogPage.pagination.pageOf', { page, total: totalPages })}
                </span>
              </span>
              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="xs"
                  icon={<ChevronLeft className="h-3.5 w-3.5" />}
                  onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
                  disabled={offset === 0 || events.isFetching}
                >
                  {t('auditLogPage.pagination.prev')}
                </Button>
                <Button
                  variant="secondary"
                  size="xs"
                  icon={<ChevronRight className="h-3.5 w-3.5" />}
                  iconPosition="right"
                  onClick={() => setOffset(offset + PAGE_SIZE)}
                  disabled={offset + PAGE_SIZE >= total || events.isFetching}
                >
                  {t('auditLogPage.pagination.next')}
                </Button>
              </div>
            </>
          ) : undefined
        }
      >
        <StateBoundary
          loading={events.isPending}
          error={events.error}
          hasData={events.data !== undefined}
          onRetry={() => void events.refetch()}
          empty={events.isSuccess && rows.length === 0}
          compact
          skeleton={
            <div className="p-4">
              <SkeletonTable rows={8} cols={6} />
            </div>
          }
          errorState={{ title: t('auditLogPage.errors.loadTitle'), body: t('auditLogPage.errors.loadBody') }}
          emptyState={
            active
              ? {
                  variant: 'filtered',
                  title: t('auditLogPage.empty.title'),
                  body: t('auditLogPage.empty.body'),
                  onClearFilters: clear,
                }
              : { title: t('auditLogPage.empty.noneTitle'), body: t('auditLogPage.empty.noneBody') }
          }
        >
          <div
            className={`transition-opacity duration-fast ${events.isPlaceholderData ? 'opacity-60' : ''}`}
            aria-busy={events.isFetching || undefined}
          >
            <AuditEventsTable rows={rows} actionLabel={actionLabel} resourceLabel={resourceLabel} />
          </div>
        </StateBoundary>
      </TableFrame>
    </div>
  )
}
