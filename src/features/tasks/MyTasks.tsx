import { useCallback, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Keyboard } from 'lucide-react'
import { useAuth } from '../../lib/session'
import { nextAction } from '../../lib/journey'
import { useEntities, useHome, useMembers, useOrgData } from '../../lib/queries'
import { Banner, Button, Kbd, PageHeader, SkeletonTable } from '../../ui'
import NextActionHeader from './components/NextActionHeader'
import StatsStrip from './components/StatsStrip'
import TaskToolbar from './components/TaskToolbar'
import TaskViews from './components/TaskViews'
import KeyboardShortcuts from './components/KeyboardShortcuts'
import { taskStats } from './components/shared'
import { useTaskListState } from './hooks/useTaskListState'
import { useTaskKeyboard } from './hooks/useTaskKeyboard'
import { useTaskActions } from './hooks/useTaskActions'
import { useTaskDeepLinks } from './hooks/useTaskDeepLinks'
import { useMyTaskScope } from './hooks/useMyTaskScope'
import { useTaskQuestionTree } from './queries'

/**
 * My Tasks (/my-tasks) — the contributor's workspace.
 *
 * Lead: the ONE next action (lib/journey.nextAction, shared with My Day):
 * work sent back first with the reviewer's note, then the most overdue, then
 * the nearest deadline. Then a strip of real counts that filters the list,
 * then the work itself as a date-grouped list, a status board or a month
 * grid. Keyboard-first: j/k, Enter, 1–3, ? (see useTaskKeyboard).
 *
 * Scope: useMyTaskScope — the active framework, widened (with a note saying
 * why) when only other frameworks hold the user's tasks.
 *
 * Deep links: `?open=<assignmentId>` expands that task, `?day=YYYY-MM-DD`
 * lists the tasks due that day (useTaskDeepLinks).
 */
export default function MyTasks() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const { query: mine, framework, tasks, widened } = useMyTaskScope()
  const entities = useEntities()
  const members = useMembers()
  const tree = useTaskQuestionTree(framework.id)
  const { data: orgData } = useOrgData()
  // The home payload knows whether the cycle's report is already published: no "publish" step after that.
  const { data: home } = useHome()
  const published = home?.summary?.report?.state === 'published'

  const state = useTaskListState(tasks)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [skipIds, setSkipIds] = useState<ReadonlySet<string>>(new Set())
  const { focusedId, registerRow, scrollToRow } = useTaskKeyboard(state, shortcutsOpen, setShortcutsOpen)
  const { setExpanded } = state
  const collapse = useCallback(
    (id: string) => {
      setExpanded((cur) => (cur === id ? null : cur))
    },
    [setExpanded],
  )
  const { update, move } = useTaskActions(tasks, collapse)

  const entityById = useMemo(() => new Map((entities.data ?? []).map((e) => [e.id, e])), [entities.data])
  const questionById = useMemo(() => new Map((tree.data ?? []).map((q) => [q.id, q])), [tree.data])
  const stats = useMemo(() => taskStats(tasks), [tasks])

  const loaded = mine.data !== undefined
  const action = useMemo(() => {
    if (!loaded) return null
    const all = orgData?.assignments.filter((a) => widened || a.framework_id === framework.id) ?? null
    const full = nextAction(user, { mine: tasks, all, org: orgData, published })
    if (skipIds.size === 0 || !full.assignment) return full
    const alt = nextAction(user, { mine: tasks.filter((a) => !skipIds.has(a.id)), all, org: orgData, published })
    return alt.assignment ? { ...full, kind: alt.kind, assignment: alt.assignment } : full
  }, [loaded, user, tasks, orgData, framework.id, widened, skipIds, published])

  const { reveal, pickDay, chooseFilter, setView } = state
  const openTask = useCallback(
    (id: string) => {
      const a = tasks.find((x) => x.id === id)
      if (!a) return
      reveal(a)
      scrollToRow(id, 'start')
    },
    [tasks, reveal, scrollToRow],
  )
  useTaskDeepLinks(loaded, openTask, pickDay)

  const hasWork = loaded && tasks.length > 0
  const description =
    !loaded || mine.error
      ? undefined
      : stats.total === 0
        ? t('tasks.page.descriptionEmpty')
        : t('tasks.page.descriptionStats', { overdue: stats.overdue, week: stats.dueThisWeek, total: stats.total })

  return (
    <div>
      <PageHeader
        title={t('tasks.page.title')}
        description={description}
        actions={
          hasWork && (
            <Button
              variant="ghost"
              size="sm"
              icon={<Keyboard className="h-4 w-4" aria-hidden />}
              onClick={() => setShortcutsOpen(true)}
              aria-keyshortcuts="?"
            >
              {t('tasks.shortcuts.button')}
              <Kbd className="ml-1">?</Kbd>
            </Button>
          )
        }
      />

      <div className="space-y-6">
        {widened && (
          <Banner tone="info" title={t('tasks.page.widenedTitle', { framework: framework.code })}>
            {t('tasks.page.widenedBody', { count: tasks.length })}
          </Banner>
        )}

        <NextActionHeader
          loading={mine.isPending}
          error={loaded ? null : mine.error}
          onRetry={() => void mine.refetch()}
          action={action}
          entityName={(a) => entityById.get(a.entityId)?.name}
          onOpenTask={(a) => openTask(a.id)}
          onSkip={() => {
            const id = action?.assignment?.id
            if (id) setSkipIds((s) => new Set(s).add(id))
          }}
          onSeeApproved={() => {
            chooseFilter('approved')
            setView('list')
          }}
          onShowSubmitted={() => {
            chooseFilter('submitted')
            setView('list')
          }}
        />

        {mine.isPending && <SkeletonTable rows={6} cols={4} />}

        {hasWork && (
          <>
            <StatsStrip stats={stats} filter={state.filter} onChange={chooseFilter} />
            <TaskToolbar
              view={state.view}
              onView={setView}
              filter={state.filter}
              onFilter={chooseFilter}
              dayFilter={state.dayFilter}
              onClearDay={() => state.setDayFilter(null)}
            />
            {tree.isError && (
              <Banner tone="warning" title={t('tasks.page.treeWarningTitle')}>
                {t('tasks.page.treeWarningBody')}
              </Banner>
            )}
            <TaskViews
              state={state}
              tasks={tasks}
              questionById={questionById}
              entityById={entityById}
              entities={entities.data ?? []}
              members={members.data ?? []}
              focusedId={focusedId}
              registerRow={registerRow}
              onUpdate={update}
              onMove={move}
              onOpen={openTask}
            />
          </>
        )}
      </div>

      <KeyboardShortcuts open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
    </div>
  )
}
