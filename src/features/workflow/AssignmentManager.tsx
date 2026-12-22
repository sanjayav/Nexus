/**
 * Assignment manager (/admin/assignments): who answers which disclosure for
 * which entity, and who reviews and approves it. This module is the page
 * shell; data, filters and layout live in ./assignments.
 */
import { useCallback, useMemo } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { Plus, Users } from 'lucide-react'
import type { QuestionAssignment } from '../../lib/api/assignments'
import { useFramework } from '../../lib/frameworks'
import JargonTooltip from '../../components/JargonTooltip'
import JourneyBar from '../../components/JourneyBar'
import { FrameworkBadge } from '../../components/FrameworkBadge'
import SavedViewsBar from '../../components/SavedViewsBar'
import { Button, EmptyState, PageHeader, SkeletonLedger, SkeletonTable, StateBoundary } from '../../ui'
import { summarize } from './assignments/model'
import { useAssignmentData } from './assignments/queries'
import { useAssignmentFilters, type SavedAssignmentView } from './assignments/useAssignmentFilters'
import { useSelection, useSheets } from './assignments/usePageState'
import { useAssignmentActions } from './assignments/useAssignmentActions'
import AssignmentStats from './assignments/AssignmentStats'
import AssignmentToolbar from './assignments/AssignmentToolbar'
import AssignmentTable from './assignments/AssignmentTable'
import type { RowHandlers } from './assignments/AssignmentRow'
import AssignmentBulkActions from './assignments/AssignmentBulkActions'
import NewAssignmentSheet from './assignments/NewAssignmentSheet'
import BulkAssignSheet from './assignments/BulkAssignSheet'
import AssignmentEditor from './assignments/AssignmentEditor'
import ChaseDialog from './assignments/ChaseDialog'
import KanbanView from './assignments/views/KanbanView'
import TreeView from './assignments/views/TreeView'
import NetworkView from './assignments/views/NetworkView'

export default function AssignmentManager() {
  const { t } = useTranslation()
  const { active: framework } = useFramework()
  const data = useAssignmentData(framework.id)
  const filters = useAssignmentFilters(data.assignments)
  const selection = useSelection(filters.filtered)
  const sheets = useSheets(data.ready)
  const actions = useAssignmentActions(data.assignments)
  const { sheet, open, close } = sheets
  const { remove, chase } = actions

  const summary = useMemo(() => summarize(data.assignments, data.questions), [data.assignments, data.questions])
  const entityById = useMemo(() => new Map(data.entities.map((e) => [e.id, e])), [data.entities])
  const departments = useMemo(
    () => [...new Set(data.assignments.map((a) => a.owningDepartment).filter((d): d is string => !!d))].sort(),
    [data.assignments],
  )

  const handlers = useMemo<RowHandlers>(
    () => ({
      onToggle: selection.toggle,
      onOpen: (a) => open({ kind: 'edit', id: a.id }),
      onChase: (a) => void chase(a),
      onChaseWithNote: (a) => open({ kind: 'chase', id: a.id }),
      onRemove: (a) => void remove([a.id]),
    }),
    [selection.toggle, open, chase, remove],
  )

  const removeFromEditor = useCallback(
    async (a: QuestionAssignment) => {
      if (await remove([a.id])) close()
    },
    [remove, close],
  )

  const editing = sheet.kind === 'edit' ? (data.assignments.find((a) => a.id === sheet.id) ?? null) : null
  const chasing = sheet.kind === 'chase' ? (data.assignments.find((a) => a.id === sheet.id) ?? null) : null
  const sheetProps = {
    frameworkId: framework.id,
    entities: data.entities,
    members: data.members,
    questions: data.questions,
    questionsLoading: data.questionsLoading,
    departments,
  }

  const renderBody = () => {
    if (data.assignments.length === 0) {
      return (
        <EmptyState
          art="setup"
          framed
          title={t('assignments.empty.noneTitle')}
          body={t('assignments.empty.noneBody')}
          cta={{ label: t('assignments.bulkAssign'), onClick: () => open({ kind: 'bulk' }) }}
          secondaryCta={{ label: t('assignments.empty.create'), onClick: () => open({ kind: 'new' }) }}
        />
      )
    }
    if (filters.filtered.length === 0) {
      return (
        <EmptyState
          variant="filtered"
          framed
          title={t('assignments.empty.noResults')}
          body={t('assignments.empty.noResultsBody')}
          onClearFilters={filters.clear}
        />
      )
    }
    switch (filters.view) {
      case 'kanban':
        return <KanbanView assignments={filters.filtered} entityById={entityById} onOpen={handlers.onOpen} />
      case 'tree':
        return <TreeView assignments={filters.filtered} entities={data.entities} onOpen={handlers.onOpen} />
      case 'network':
        return <NetworkView assignments={filters.filtered} entities={data.entities} />
      case 'list':
        return (
          <AssignmentTable
            rows={filters.filtered}
            entityById={entityById}
            grouped={filters.filters.entity === 'all'}
            selected={selection.selected}
            handlers={handlers}
            footer={
              <>
                <span className="tabular-nums">
                  {filters.active
                    ? t('assignments.showing', { shown: filters.filtered.length, total: data.assignments.length })
                    : t('assignments.table.count', { count: data.assignments.length })}
                </span>
                {filters.active && (
                  <Button variant="link" size="sm" onClick={filters.clear}>
                    {t('assignments.clearFilters')}
                  </Button>
                )}
              </>
            }
          />
        )
    }
  }

  return (
    <>
      <PageHeader
        journey={<JourneyBar variant="compact" highlight="assign" />}
        title={t('assignments.title')}
        meta={<FrameworkBadge size="md" />}
        description={
          <Trans
            i18nKey="assignments.description"
            values={{ framework: framework.code }}
            components={{
              rbac: <JargonTooltip term="RBAC" />,
              b: <strong className="font-medium text-[var(--text-primary)]" />,
            }}
          />
        }
        actions={
          <>
            <Button variant="secondary" icon={<Users className="h-4 w-4" />} onClick={() => open({ kind: 'bulk' })}>
              {t('assignments.bulkAssign')}
            </Button>
            <Button icon={<Plus className="h-4 w-4" />} onClick={() => open({ kind: 'new' })}>
              {t('assignments.newAssignment')}
            </Button>
          </>
        }
      />

      <StateBoundary
        loading={data.loading}
        error={data.error}
        hasData={data.ready}
        onRetry={data.retry}
        errorState={{ title: t('assignments.errors.loadTitle') }}
        skeleton={
          <div className="space-y-8">
            <SkeletonLedger items={4} />
            <SkeletonTable rows={8} cols={6} />
          </div>
        }
      >
        {() => (
          <>
            <AssignmentStats
              summary={summary}
              framework={framework.code}
              coverageLoading={data.questionsLoading}
              onStatus={filters.setStatus}
              onUnassigned={() => open({ kind: 'bulk' })}
            />
            {data.assignments.length > 0 && (
              <div className="mb-3 space-y-3">
                <SavedViewsBar<SavedAssignmentView>
                  page="assignment-manager"
                  filters={filters.saved}
                  onApply={filters.applySaved}
                />
                <AssignmentToolbar state={filters} entities={data.entities} assignments={data.assignments} />
              </div>
            )}
            {renderBody()}
          </>
        )}
      </StateBoundary>

      <AssignmentBulkActions
        count={selection.selected.size}
        busy={actions.removing || actions.settingDue}
        onClear={selection.clear}
        onRemove={() =>
          void remove([...selection.selected]).then((ok) => {
            if (ok) selection.clear()
          })
        }
        onSetDue={async (due) => {
          const ok = await actions.setDue([...selection.selected], due)
          if (ok) selection.clear()
          return ok
        }}
      />

      <NewAssignmentSheet open={sheet.kind === 'new'} onClose={close} frameworkCode={framework.code} {...sheetProps} />
      <BulkAssignSheet open={sheet.kind === 'bulk'} onClose={close} {...sheetProps} />
      <AssignmentEditor
        assignment={editing}
        entity={editing ? entityById.get(editing.entityId) : undefined}
        members={data.members}
        departments={departments}
        onClose={close}
        onChase={(a) => open({ kind: 'chase', id: a.id })}
        onRemove={(a) => void removeFromEditor(a)}
      />
      <ChaseDialog assignment={chasing} busy={actions.chasing} onClose={close} onSend={chase} />
    </>
  )
}
