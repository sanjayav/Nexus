import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, ArrowLeft, BookOpen, Lock as LockIcon } from 'lucide-react'
import { useAuth } from '../auth/AuthContext'
import { RoomProvider, useIsInsideRoom, useOthers, useUpdateMyPresence } from '../../lib/liveblocks'
import { EmptyState, Skeleton, StateBoundary, StatusPill, Tabs, notify } from '../../ui'
import { reportsApi, type Person, type ReportDetail, type SectionDto, type SourceDto } from './api'
import { REPORT_STATE_TONE, SECTION_TONE, errorMessage, yearLabel } from './present'
import SectionEditor, { type SectionEditorHandle } from './components/SectionEditor'
import DataPanel from './components/DataPanel'
import SignoffPanel from './components/SignoffPanel'
import { SectionActions, SectionAssign } from './components/SectionWorkflow'

type Panel = 'data' | 'section' | 'signoff'
type MobilePane = 'outline' | 'body' | 'panel'

/** Report rooms share the org-scoped Liveblocks pattern (`nexus:<orgId>:*`, api/_liveblocks.ts). */
const reportRoomId = (orgId: string, reportId: string) => `nexus:${orgId}:report:${reportId}`

/**
 * /reports/:reportId — the collaborative report builder: outline with owner
 * and status, the section editor with live data chips, and the data /
 * section / sign-off panels. Presence shows who is in which section; the edit
 * lease on the server keeps it to one author per section.
 */
export default function ReportBuilder() {
  const { reportId = '' } = useParams()
  const { user } = useAuth()
  const { t } = useTranslation()
  const room = user?.tenantId ? reportRoomId(user.tenantId, reportId) : null
  const body = <Builder reportId={reportId} />
  if (!room) return body
  return (
    <RoomProvider id={room} initialPresence={{ userId: user?.id ?? null, name: user?.name ?? user?.email ?? t('reports.builder.someone'), email: user?.email ?? '', color: '', activeCellId: null, selectionAt: Date.now() }}>
      {body}
    </RoomProvider>
  )
}

function Builder({ reportId }: { reportId: string }) {
  const { t, i18n } = useTranslation()
  const [params, setParams] = useSearchParams()
  const [d, setD] = useState<ReportDetail | null>(null)
  const [people, setPeople] = useState<Person[]>([])
  const [error, setError] = useState<unknown>(null)
  const [editing, setEditing] = useState(false)
  const [mobile, setMobile] = useState<MobilePane>('body')
  const editor = useRef<SectionEditorHandle>(null)
  const inRoom = useIsInsideRoom()

  const load = useCallback(async () => {
    try {
      const next = await reportsApi.detail(reportId)
      setD(next)
      setError(null)
      if (next.me.canSeeDrafts && people.length === 0) reportsApi.people().then(setPeople).catch(() => {})
    } catch (e) {
      setError(e)
    }
  }, [reportId, people.length])
  useEffect(() => { void load() }, [load])

  const sectionId = params.get('section') ?? d?.sections[0]?.id ?? null
  const section = d?.sections.find(s => s.id === sectionId) ?? null
  const panel = (params.get('panel') as Panel | null) ?? (d && ['pending_signoff', 'locked', 'published'].includes(d.report.state) ? 'signoff' : 'data')
  const setQuery = (k: string, v: string) => { const n = new URLSearchParams(params); n.set(k, v); setParams(n, { replace: true }) }

  const selectSection = async (id: string) => {
    if (editor.current?.editing) await editor.current.finish()
    setQuery('section', id)
    setMobile('body')
  }

  const insert = (s: SourceDto) => {
    if (!editor.current?.insert(s)) notify.info(t('reports.data.hintEdit'))
  }

  const chapters = useMemo(() => {
    const out: Array<{ chapter: string; sections: SectionDto[] }> = []
    for (const s of d?.sections ?? []) {
      const last = out[out.length - 1]
      if (last && last.chapter === s.chapter) last.sections.push(s)
      else out.push({ chapter: s.chapter, sections: [s] })
    }
    return out
  }, [d?.sections])

  return (
    <StateBoundary
      loading={!d && !error}
      error={error}
      hasData={!!d}
      onRetry={() => void load()}
      errorState={{ variant: 'error', title: t('reports.builder.loadFailed'), body: errorMessage(error, t) }}
      skeleton={<div className="grid lg:grid-cols-[260px_1fr_340px] gap-4"><Skeleton height={420} /><Skeleton height={420} /><Skeleton height={420} /></div>}
    >
      {d && (
        <div className="space-y-4">
          <header className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="min-w-0">
              <Link to="/reports" className="inline-flex items-center gap-1 text-caption text-[var(--text-tertiary)] hover:text-[var(--text-primary)]"><ArrowLeft className="w-3.5 h-3.5" />{t('reports.builder.back')}</Link>
              <h1 className="type-h2 text-[var(--text-primary)] mt-1 break-words" lang={d.report.language === 'zh' ? 'zh-CN' : 'en'}>{d.report.title}</h1>
              <div className="flex flex-wrap items-center gap-2 mt-1.5">
                <span data-testid="report-state"><StatusPill tone={REPORT_STATE_TONE[d.report.state]}>{t(`reports.state.${d.report.state}`)}</StatusPill></span>
                <span className="text-caption text-[var(--text-tertiary)]">{t('reports.builder.meta', { period: yearLabel(d.report.year, i18n.language), owner: d.report.ownerName ?? '—' })}</span>
                {inRoom && <Presence sectionTitles={new Map(d.sections.map(s => [s.id, s.number]))} />}
              </div>
            </div>
            <Link to={`/reports/${d.report.id}/read`} className="self-start lg:self-auto inline-flex items-center gap-1.5 h-9 px-3.5 rounded-[var(--radius-md)] border border-[var(--border-default)] text-small font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-hover)]">
              <BookOpen className="w-4 h-4" />{t('reports.builder.preview')}
            </Link>
          </header>

          {(d.report.state === 'pending_signoff' || d.report.state === 'locked' || d.report.state === 'published') && (
            <p className="flex items-start gap-2 p-3 rounded-[var(--radius-md)] bg-[var(--bg-secondary)] text-small text-[var(--text-primary)]">
              <LockIcon className="w-4 h-4 mt-0.5 flex-shrink-0" aria-hidden />{t(`reports.builder.frozenBanner.${d.report.state}`)}
            </p>
          )}

          <div className="lg:hidden">
            <Tabs
              aria-label={t('reports.builder.panes')}
              activeTab={mobile}
              onChange={id => setMobile(id as MobilePane)}
              tabs={[{ id: 'outline', label: t('reports.builder.outline') }, { id: 'body', label: t('reports.builder.body') }, { id: 'panel', label: t('reports.builder.panel') }]}
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)_340px] items-start">
            {/* Outline */}
            <nav aria-label={t('reports.builder.outline')} className={`surface-paper p-3 ${mobile === 'outline' ? '' : 'hidden'} lg:block`}>
              <div className="flex items-center justify-between px-1 mb-2">
                <span className="text-small font-semibold text-[var(--text-primary)]">{t('reports.builder.outline')}</span>
                <span className="text-caption text-[var(--text-tertiary)] tabular-nums">{d.sections.filter(s => s.status === 'final').length}/{d.sections.length}</span>
              </div>
              {chapters.map(c => (
                <div key={c.chapter} className="mb-2">
                  <div className="px-1 text-caption font-semibold text-[var(--text-tertiary)]">{c.chapter}</div>
                  <ul>
                    {c.sections.map(s => (
                      <li key={s.id}>
                        <button type="button" onClick={() => void selectSection(s.id)} aria-current={s.id === sectionId ? 'true' : undefined}
                          className={`w-full text-left px-2 py-1.5 rounded-[var(--radius-sm)] flex items-start gap-2 ${s.id === sectionId ? 'bg-[var(--color-brand-soft)]' : 'hover:bg-[var(--bg-hover)]'}`}>
                          <span className="tabular-nums text-caption text-[var(--text-tertiary)] w-7 flex-shrink-0 pt-0.5">{s.number}</span>
                          <span className="min-w-0 flex-1">
                            <span className="block type-small text-[var(--text-primary)] break-words">{s.title}</span>
                            <span className="flex flex-wrap items-center gap-1 mt-0.5">
                              <StatusPill size="sm" tone={SECTION_TONE[s.status]}>{t(`reports.sectionStatus.${s.status}`)}</StatusPill>
                              {s.stale && <AlertTriangle className="w-3.5 h-3.5 text-[var(--status-warning)]" aria-label={t('reports.section.staleFlag')} />}
                              {s.ownerName && <span className="text-caption text-[var(--text-tertiary)] truncate">{s.ownerName}</span>}
                            </span>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </nav>

            {/* Section */}
            <main className={`surface-paper p-4 sm:p-5 min-w-0 ${mobile === 'body' ? '' : 'hidden'} lg:block`}>
              {!section ? (
                <EmptyState art="setup" title={t('reports.builder.noSectionTitle')} body={t('reports.builder.noSectionBody')} />
              ) : (
                <>
                  <div className="text-caption text-[var(--text-tertiary)]">{section.chapter}</div>
                  <h2 className="type-h3 text-[var(--text-primary)] mb-3" data-testid="section-title">{section.number} {section.title}</h2>
                  {d.me.canSeeDrafts ? (
                    <>
                      <SectionEditor
                        key={section.id}
                        ref={editor}
                        section={section}
                        citations={d.citations}
                        language={d.report.language}
                        onSaved={() => void load()}
                        onEditingChange={setEditing}
                      />
                      <SectionActions section={section} beforeAction={async () => { await editor.current?.finish() }} onDone={() => void load()} />
                    </>
                  ) : (
                    <EmptyState density="compact" art={false} title={t('reports.builder.versionsOnlyTitle')} body={t('reports.builder.versionsOnlyBody')} />
                  )}
                </>
              )}
            </main>

            {/* Panels */}
            <aside className={`surface-paper p-4 ${mobile === 'panel' ? '' : 'hidden'} lg:block`} aria-label={t('reports.builder.panel')}>
              <Tabs
                aria-label={t('reports.builder.panel')}
                activeTab={panel}
                onChange={id => setQuery('panel', id)}
                tabs={[
                  ...(d.me.canSeeDrafts ? [{ id: 'data', label: t('reports.builder.tabData') }, { id: 'section', label: t('reports.builder.tabSection') }] : []),
                  { id: 'signoff', label: t('reports.builder.tabSignoff') },
                ]}
              />
              <div className="mt-4">
                {panel === 'data' && d.me.canSeeDrafts && (
                  <DataPanel reportId={d.report.id} section={section} citations={d.citations} language={d.report.language} canInsert={editing} onInsert={insert} onChanged={() => void load()} />
                )}
                {panel === 'section' && section && d.me.canSeeDrafts && <SectionAssign section={section} people={people} onDone={() => void load()} />}
                {panel === 'signoff' && <SignoffPanel d={d} onChanged={() => void load()} />}
              </div>
            </aside>
          </div>
        </div>
      )}
    </StateBoundary>
  )
}

/** Others in the report room, and which section each one has open. */
function Presence({ sectionTitles }: { sectionTitles: Map<string, string> }) {
  const { t } = useTranslation()
  const others = useOthers()
  const update = useUpdateMyPresence()
  const [params] = useSearchParams()
  const sectionId = params.get('section')
  useEffect(() => { update({ activeCellId: sectionId, selectionAt: Date.now() }) }, [sectionId, update])
  if (others.length === 0) return null
  return (
    <span className="inline-flex items-center gap-1.5 text-caption text-[var(--text-secondary)]" aria-live="polite">
      {others.slice(0, 4).map(o => {
        const where = o.presence.activeCellId ? sectionTitles.get(o.presence.activeCellId) : null
        return (
          <span key={o.connectionId} className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-[var(--bg-secondary)]">
            <span className="w-2 h-2 rounded-full" style={{ background: o.info?.color ?? 'var(--color-brand)' }} aria-hidden />
            {where ? t('reports.builder.presenceIn', { name: o.info?.name ?? '', section: where }) : (o.info?.name ?? '')}
          </span>
        )
      })}
    </span>
  )
}
