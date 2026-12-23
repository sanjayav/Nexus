import { useCallback, useEffect, useMemo } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Table2 } from 'lucide-react'
import { itemLabel } from '../../lib/itemLabel'
import SetupGuard from '../../components/SetupGuard'
import ValueEntry from '../../components/value-entry/ValueEntry'
import { itemSectionLabel, itemSubsectionLabel } from '../../components/value-entry/labels'
import { Button, PageHeader, StateBoundary, StatusPill } from '../../ui'
import type { QuestionAssignment } from './api'
import { useMyAssignments, usePatchAssignmentCache } from '../../lib/queries'
import { useEntryContext } from './queries'
import { entryModeParam, outlineOrder } from './entry/model'
import EntryFacts from './entry/EntryFacts'
import EntryOutline from './entry/EntryOutline'
import EntrySkeleton from './entry/EntrySkeleton'

/** The questionnaire's target column is the 2026 target (`target_fy2026`). */
const TARGET_YEAR = 2026

/**
 * /data/entry/:questionId — the contributor's screen for one figure. A sticky
 * outline of their tasks on the left; one centre column with what is asked,
 * for which entity and by when (header), then the shared <ValueEntry> (value,
 * evidence, note, history, linked data, discussion, sticky submit bar) — the
 * same surface as the My Tasks panel and the disclosure-editor rail.
 *
 * `?assignment=<id>` picks the assignment (from My Tasks "Open full page");
 * otherwise the caller's open assignment for this question is used.
 * `?mode=Manual|Calculator` preselects the entry mode.
 */
export default function DataEntry() {
  const { questionId = '' } = useParams<{ questionId: string }>()
  const [searchParams, setSearchParams] = useSearchParams()
  const navigate = useNavigate()
  const { t, i18n } = useTranslation()
  const ctx = useEntryContext(questionId, searchParams.get('assignment'))
  const mine = useMyAssignments()
  const outline = useMemo(() => outlineOrder(mine.data ?? []), [mine.data])
  const patchCache = usePatchAssignmentCache()
  const onAssignmentChange = useCallback((next: QuestionAssignment) => patchCache(next.id, next), [patchCache])

  // Pin the assignment that was opened: once it is submitted it stops being
  // "the open one", and the page must not jump to a sibling assignment.
  const pinnedId = ctx.kind === 'ready' ? (ctx.assignment?.id ?? null) : null
  useEffect(() => {
    if (!pinnedId || searchParams.get('assignment')) return
    const next = new URLSearchParams(searchParams)
    next.set('assignment', pinnedId)
    setSearchParams(next, { replace: true })
  }, [pinnedId, searchParams, setSearchParams])

  if (ctx.kind === 'empty') return <SetupGuard onReady={ctx.retry} />

  return (
    <StateBoundary
      loading={ctx.kind === 'loading'}
      error={ctx.kind === 'error' ? ctx.error : null}
      onRetry={ctx.kind === 'error' ? ctx.retry : undefined}
      errorState={{ title: t('dataEntry.entry.unableToLoad'), body: t('dataEntry.page.loadErrorBody') }}
      empty={ctx.kind === 'notfound'}
      emptyState={{
        art: 'noData',
        title: t('dataEntry.entry.notFound'),
        body: t('dataEntry.entry.notFoundBody'),
        cta: { label: t('dataEntry.page.backToTasks'), onClick: () => void navigate('/my-tasks') },
      }}
      skeleton={<EntrySkeleton />}
    >
      {() => {
        if (ctx.kind !== 'ready') return null
        const { item, assignment, entities, members } = ctx
        const entity = assignment ? entities.find((e) => e.id === assignment.entityId) : undefined
        const role = t(`workflowStatus.role.${item.default_workflow_role}`, {
          defaultValue: item.default_workflow_role,
        })
        // Section names without a translation would leak English into a Chinese
        // trail; there the item code stands in for them.
        const zh = i18n.language.startsWith('zh')
        const trail = [itemSectionLabel(t, item), itemSubsectionLabel(t, item)].filter(
          (label) => label !== '' && !(zh && (label === item.section || label === item.subsection)),
        )
        const crumbs = trail.length > 0 ? trail : [item.gri_code]
        return (
          <div
            className={
              outline.length > 1
                ? 'grid grid-cols-1 items-start gap-x-12 xl:grid-cols-[256px_minmax(0,760px)] xl:justify-center'
                : 'mx-auto w-full max-w-[760px]'
            }
          >
            {outline.length > 1 && (
              <aside className="nx-scroll-quiet hidden max-h-[calc(100dvh-160px)] overflow-y-auto xl:sticky xl:top-6 xl:block">
                <EntryOutline assignments={outline} currentId={assignment?.id ?? null} />
              </aside>
            )}
            <div className="min-w-0">
              <PageHeader
                breadcrumbs={[
                  { label: t('dataEntry.page.backToTasks'), to: '/my-tasks' },
                  ...crumbs.map((label) => ({ label })),
                ]}
                eyebrow={
                  <span className="flex items-baseline gap-2">
                    <span className="type-micro font-mono">{item.gri_code}</span>
                    <span className="text-caption">{role}</span>
                  </span>
                }
                title={itemLabel(item, i18n.language)}
                meta={assignment ? <StatusPill status={assignment.status} /> : undefined}
                actions={
                  <Button
                    variant="secondary"
                    size="sm"
                    icon={<Table2 className="h-3.5 w-3.5" aria-hidden />}
                    onClick={() => void navigate('/data/spreadsheet')}
                  >
                    {t('dataEntry.page.openSpreadsheet')}
                  </Button>
                }
              >
                <EntryFacts item={item} assignment={assignment} entity={entity} targetYear={TARGET_YEAR} />
              </PageHeader>

              <ValueEntry
                key={`${item.id}:${assignment?.id ?? 'none'}`}
                variant="page"
                question={item}
                assignment={assignment}
                onAssignmentChange={onAssignmentChange}
                entities={entities}
                members={members}
                initialMode={entryModeParam(searchParams.get('mode'))}
                onPeerClick={(peer) => void navigate(`/data/entry/${peer.questionnaire_item_id}`)}
              />
            </div>
          </div>
        )
      }}
    </StateBoundary>
  )
}
