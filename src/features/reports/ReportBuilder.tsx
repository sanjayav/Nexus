import { useRef, useState } from 'react'
import { useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../../lib/session'
import { RoomProvider, useIsInsideRoom } from '../../lib/liveblocks'
import { Skeleton, SkeletonText, StateBoundary, Tabs, notify } from '../../ui'
import type { SourceDto } from './api'
import { useReportDetail, useReportPeople } from './queries'
import { errorMessage } from './present'
import type { SectionEditorHandle } from './components/SectionEditor'
import BuilderHeader from './builder/BuilderHeader'
import OutlineRail from './builder/OutlineRail'
import DocumentCanvas from './builder/DocumentCanvas'
import ContextPanel from './builder/ContextPanel'
import Presence from './builder/Presence'
import { useBuilderNav } from './builder/useBuilderNav'

type MobilePane = 'outline' | 'body' | 'panel'

/** Report rooms share the org-scoped Liveblocks pattern (`nexus:<orgId>:*`, server/collab/liveblocks.ts). */
const reportRoomId = (orgId: string, reportId: string) => `nexus:${orgId}:report:${reportId}`

/**
 * /reports/:reportId — the report builder: a table-of-contents rail, the
 * document canvas, and the context panel (data / section / sign-off).
 * Presence shows who is in which section; the edit lease on the server keeps
 * it to one author per section.
 */
export default function ReportBuilder() {
  const { reportId = '' } = useParams()
  const { user } = useAuth()
  const { t } = useTranslation()
  const room = user?.tenantId ? reportRoomId(user.tenantId, reportId) : null
  const body = <Builder reportId={reportId} />
  if (!room) return body
  return (
    <RoomProvider
      id={room}
      initialPresence={{
        userId: user?.id ?? null,
        name: user?.name ?? user?.email ?? t('reports.builder.someone'),
        email: user?.email ?? '',
        color: '',
        activeCellId: null,
        selectionAt: Date.now(),
      }}
    >
      {body}
    </RoomProvider>
  )
}

function BuilderSkeleton() {
  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <Skeleton height={14} width={180} />
        <Skeleton height={30} width={420} />
        <Skeleton height={20} width={560} />
      </div>
      <div className="grid gap-6 lg:grid-cols-[232px_minmax(0,1fr)_320px]">
        <SkeletonText lines={8} />
        <Skeleton height={520} rounded="lg" />
        <SkeletonText lines={6} />
      </div>
    </div>
  )
}

function Builder({ reportId }: { reportId: string }) {
  const { t } = useTranslation()
  const detail = useReportDetail(reportId)
  const d = detail.data
  const people = useReportPeople(d?.me.canSeeDrafts === true)
  const nav = useBuilderNav(d)
  const editor = useRef<SectionEditorHandle>(null)
  const [editing, setEditing] = useState(false)
  const [mobile, setMobile] = useState<MobilePane>('body')
  const inRoom = useIsInsideRoom()

  const selectSection = async (id: string) => {
    if (editor.current?.editing) await editor.current.finish()
    nav.setSection(id)
    setMobile('body')
  }
  const insert = (s: SourceDto) => {
    if (!editor.current?.insert(s)) notify.info(t('reports.data.hintEdit'))
  }
  const pane = (p: MobilePane) => (mobile === p ? '' : 'max-lg:hidden')

  return (
    <StateBoundary
      loading={detail.isPending}
      error={detail.error}
      hasData={d !== undefined}
      onRetry={() => void detail.refetch()}
      errorState={{ title: t('reports.builder.loadFailed'), body: errorMessage(detail.error, t) }}
      skeleton={<BuilderSkeleton />}
    >
      {d && (
        <>
          <BuilderHeader
            d={d}
            presence={
              inRoom ? (
                <Presence sectionId={nav.sectionId} sectionNumbers={new Map(d.sections.map((s) => [s.id, s.number]))} />
              ) : undefined
            }
          />
          <div className="mb-4 lg:hidden">
            <Tabs
              aria-label={t('reports.builder.panes')}
              activeTab={mobile}
              onChange={(id) => setMobile(id as MobilePane)}
              tabs={[
                { id: 'outline', label: t('reports.builder.outline') },
                { id: 'body', label: t('reports.builder.body') },
                { id: 'panel', label: t('reports.builder.panel') },
              ]}
            />
          </div>
          <div className="grid items-start gap-6 lg:grid-cols-[216px_minmax(0,1fr)_300px] xl:grid-cols-[232px_minmax(0,1fr)_340px] xl:gap-8">
            <OutlineRail
              sections={d.sections}
              activeId={nav.sectionId}
              onSelect={(id) => void selectSection(id)}
              className={pane('outline')}
            />
            <DocumentCanvas
              ref={editor}
              d={d}
              section={nav.section}
              onEditingChange={setEditing}
              className={pane('body')}
            />
            <ContextPanel
              d={d}
              section={nav.section}
              panel={nav.panel}
              onPanel={nav.setPanel}
              people={people.data ?? []}
              canInsert={editing}
              onInsert={insert}
              className={pane('panel')}
            />
          </div>
        </>
      )}
    </StateBoundary>
  )
}
