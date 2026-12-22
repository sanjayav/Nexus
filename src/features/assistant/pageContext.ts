/**
 * What the assistant is told about the page on screen: the route, the open
 * reporting year, the active framework, the report and the item the page has
 * open. These are hints for the server (it re-checks every id against the
 * caller's access); the user sees each one as a chip and can remove it.
 */
import { useContext, useEffect, useMemo, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import type { AiPageContext } from '../../lib/api/ai'
import type { AssistantScope } from '../../lib/assistantSlot'
import { FrameworkContext } from '../../lib/frameworks'
import { useActiveReportingYear } from '../../lib/queries'
import { useAiSelection } from '../../components/ai/pageSelection'

export type ContextChipId = 'page' | 'period' | 'framework' | 'selected'

export interface ContextChip {
  id: ContextChipId
  label: string
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** The report a path is inside (`/reports/<id>` and below), if any. */
export function reportIdOf(pathname: string): string | null {
  const id = /^\/reports\/([^/]+)/.exec(pathname)?.[1]
  return id && UUID.test(id) ? id : null
}

/** The page's own title as the user reads it (its first heading), once the page has rendered. */
function usePageTitle(pathname: string): string {
  const [title, setTitle] = useState('')
  useEffect(() => {
    const read = () => setTitle(document.querySelector('#main-content h1')?.textContent.trim().slice(0, 60) ?? '')
    read()
    const timers = [window.setTimeout(read, 300), window.setTimeout(read, 1500)]
    return () => timers.forEach((id) => window.clearTimeout(id))
  }, [pathname])
  return title
}

export function buildContext(input: {
  pathname: string
  scope: AssistantScope
  year: number | null
  frameworkId: string | null
  reportId: string | null
  selected: AiPageContext['selected'] | null
  removed: ReadonlySet<ContextChipId>
}): AiPageContext {
  const { removed } = input
  const page = !removed.has('page')
  const context: AiPageContext = { scope: input.scope }
  if (page) context.route = input.pathname.slice(0, 200)
  if (page && input.reportId) context.reportId = input.reportId
  if (!removed.has('period') && input.year != null) context.reportingYear = input.year
  if (!removed.has('framework') && input.frameworkId) context.frameworkId = input.frameworkId.slice(0, 40)
  if (page && !removed.has('selected') && input.selected) context.selected = input.selected
  return context
}

export function usePageContext(scope: AssistantScope) {
  const { t } = useTranslation()
  const { pathname } = useLocation()
  const title = usePageTitle(pathname)
  const yearState = useActiveReportingYear()
  const year = yearState.kind === 'ready' ? yearState.year.year : null
  const framework = useContext(FrameworkContext)?.active ?? null
  const selection = useAiSelection()
  const reportId = reportIdOf(pathname) ?? selection?.reportId ?? null

  // A chip removed on one page comes back on the next: the context is the page's.
  const [removed, setRemoved] = useState<{ at: string; ids: ReadonlySet<ContextChipId> }>({
    at: pathname,
    ids: new Set(),
  })
  const ids = removed.at === pathname ? removed.ids : EMPTY
  const remove = (id: ContextChipId) => setRemoved({ at: pathname, ids: new Set([...ids, id]) })

  const selected = useMemo(
    () => (selection ? { kind: selection.kind, id: selection.id, label: selection.label } : null),
    [selection],
  )
  const context = useMemo(
    () => buildContext({ pathname, scope, year, frameworkId: framework?.id ?? null, reportId, selected, removed: ids }),
    [pathname, scope, year, framework?.id, reportId, selected, ids],
  )

  const chips: ContextChip[] = []
  if (!ids.has('page')) {
    chips.push({
      id: 'page',
      label: title ? t('assistant.context.page', { title }) : t('assistant.context.pageUntitled'),
    })
    if (selected && !ids.has('selected'))
      chips.push({ id: 'selected', label: selected.label || t(`assistant.context.kind.${selected.kind}`) })
  }
  if (year != null && !ids.has('period')) chips.push({ id: 'period', label: t('assistant.context.period', { year }) })
  if (framework && !ids.has('framework')) chips.push({ id: 'framework', label: framework.code })

  return { context, chips, remove, reportId }
}

const EMPTY: ReadonlySet<ContextChipId> = new Set()
