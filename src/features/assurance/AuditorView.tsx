import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowLeft, Eye, Hash, Shield, X } from 'lucide-react'
import { itemLabel } from '../../lib/itemLabel'
import {
  nexus,
  collection,
  type NexusQuestionnaireItem,
  type NexusHistoricalPoint,
  type ApprovedValue,
  type AssignmentHistory,
} from '../../lib/api'
import { orgStore, type OrgEntity } from '../../lib/orgStore'
import { activePeriodId, currentFromApproved, type CurrentValue } from '../../lib/collectionValues'
import { verifyApproval } from '../../lib/approvalHash'
import { buildTemplate, truncateHash, type TemplateSection, capitalLabelKey, subsectionLabelKey } from '../../lib/spdTemplate'
import { useFmt } from '../../lib/fmt'
import { useOrgBrand } from '../../lib/useOrgBrand'
import SetupGuard from '../../components/SetupGuard'
import { Button } from '../../ui'
import { EmptyState, SealCheck, Skeleton, StateBoundary, StatusPill } from '../../ui'
import { dur, ease, staggerDelay } from '../../ui/motion'

type Approved = CurrentValue & { approvals: ApprovedValue[] }

type Ready = {
  items: NexusQuestionnaireItem[]
  historyByItem: Map<string, NexusHistoricalPoint[]>
  currentByItem: Map<string, Approved>
  entities: OrgEntity[]
  year: number
}

interface Lineage { approval: ApprovedValue; verified: boolean; history: AssignmentHistory }

type Panel =
  | null
  | { kind: 'loading'; dv: Approved; item: NexusQuestionnaireItem }
  | { kind: 'error'; dv: Approved; item: NexusQuestionnaireItem; error: string }
  | { kind: 'ready'; dv: Approved; item: NexusQuestionnaireItem; lineage: Lineage[] }

/**
 * Auditor view — read-only: the APPROVED figures of the open period (the same
 * approvals reports cite). Every value opens its lineage: each entity's
 * approval with its content hash recomputed in the browser, and the
 * assignment's history from entry through review to approval.
 */
export default function AuditorView() {
  const navigate = useNavigate()
  const { t } = useTranslation()
  const brand = useOrgBrand()
  const [data, setData] = useState<Ready | null>(null)
  const [empty, setEmpty] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)
  const [panel, setPanel] = useState<Panel>(null)

  const load = async () => {
    setLoading(true)
    setError(null)
    try {
      const items = await nexus.tree()
      if (items.length === 0) { setEmpty(true); return }
      const [entries, periods, entities] = await Promise.all([
        Promise.all(items.map(async it => [it.id, await nexus.historical(it.id)] as const)),
        orgStore.listPeriods(),
        orgStore.listEntities(),
      ])
      const periodId = activePeriodId(periods, 'gri')
      const approved = periodId ? await collection.approvedValues({ periodId, frameworkId: 'gri' }) : []
      setData({
        items, historyByItem: new Map(entries), currentByItem: currentFromApproved(approved), entities,
        year: periods.find(p => p.id === periodId)?.year ?? new Date().getFullYear(),
      })
      setEmpty(false)
    } catch (e) {
      setError(e ?? new Error(t('auditor.view.failedToLoad')))
    } finally {
      setLoading(false)
    }
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void load() }, [])

  const openTrail = async (cv: CurrentValue, item: NexusQuestionnaireItem) => {
    const dv = cv as Approved
    setPanel({ kind: 'loading', dv, item })
    try {
      const lineage = await Promise.all(dv.approvals.map(async approval => ({
        approval,
        verified: await verifyApproval(approval),
        history: await collection.history(approval.assignmentId),
      })))
      setPanel({ kind: 'ready', dv, item, lineage })
    } catch (e) {
      setPanel({ kind: 'error', dv, item, error: e instanceof Error ? e.message : t('auditor.view.failed') })
    }
  }

  const groupSections = useMemo<TemplateSection[]>(() => (data ? buildTemplate(data.items, data.historyByItem, data.currentByItem, 'group') : []), [data])
  const jvSections = useMemo<TemplateSection[]>(() => (data ? buildTemplate(data.items, data.historyByItem, data.currentByItem, 'jv') : []), [data])

  if (empty) return <SetupGuard onReady={load} />

  const orgName = brand.name && brand.name !== 'Nexus' ? brand.name : t('auditor.view.orgFallback')

  return (
    <div>
      {/* Toolbar */}
      <div className="flex items-center justify-between gap-3 mb-6 flex-wrap">
        <button
          type="button"
          onClick={() => navigate('/reports')}
          className="h-9 -ml-2 px-2 inline-flex items-center gap-2 rounded-[var(--radius-md)] text-small font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)]"
        >
          <ArrowLeft className="w-4 h-4" /> {t('auditor.view.back')}
        </button>
        <div className="flex items-center gap-2">
          <StatusPill tone="brand" icon={<Shield />}>{t('auditor.view.readOnly')}</StatusPill>
          <Button variant="secondary" size="sm" icon={<Eye className="w-3.5 h-3.5" />} onClick={() => navigate('/reports')}>
            {t('auditor.view.pdfPreview')}
          </Button>
        </div>
      </div>

      <StateBoundary
        loading={loading}
        error={error}
        hasData={!!data}
        onRetry={() => void load()}
        errorState={{ variant: 'error', title: t('auditor.view.unableToLoad'), body: t('auditor.view.unableToLoadBody') }}
        skeleton={<AuditorSkeleton />}
      >
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_400px] items-start">
          <article className="surface-paper min-w-0">
            <header className="px-5 sm:px-8 pt-7 pb-6 border-b border-[var(--border-subtle)]">
              <div className="text-small font-semibold text-[var(--color-brand-strong)]">{t('auditor.view.eyebrow')}</div>
              <h1 className="type-h1 text-[var(--text-primary)] mt-1">{t('auditor.view.title', { org: orgName, year: data?.year ?? new Date().getFullYear() })}</h1>
              <p className="type-small text-[var(--text-secondary)] mt-2 max-w-[68ch]">{t('auditor.view.intro')}</p>
            </header>
            <TrailBlock heading={orgName} sections={groupSections} onOpen={openTrail} activeId={panel?.dv.id ?? null} />
            {jvSections.length > 0 && <TrailBlock heading={t('auditor.view.jvHeading')} sections={jvSections} onOpen={openTrail} activeId={panel?.dv.id ?? null} />}
          </article>

          {/* Lineage panel: sticky on desktop, a sheet on mobile */}
          <aside
            aria-label={t('auditor.view.panelAria')}
            className={`${panel ? 'fixed inset-0 z-50 flex flex-col !rounded-none lg:!rounded-[var(--radius-xl)]' : 'hidden'} surface-paper overflow-hidden lg:z-auto lg:flex lg:flex-col lg:sticky lg:inset-auto lg:top-0 lg:max-h-[calc(100vh-120px)]`}
          >
            {panel ? (
              <TrailPanel panel={panel} onClose={() => setPanel(null)} entities={data?.entities ?? []} year={data?.year ?? new Date().getFullYear()} />
            ) : (
              <EmptyState density="compact" art="inbox" title={t('auditor.view.drillTitle')} body={t('auditor.view.drillBody')} />
            )}
          </aside>
        </div>
      </StateBoundary>
    </div>
  )
}

function TrailBlock({ heading, sections, onOpen, activeId }: {
  heading: string
  sections: TemplateSection[]
  onOpen: (dv: CurrentValue, item: NexusQuestionnaireItem) => void
  activeId: string | null
}) {
  const { t, i18n } = useTranslation()
  const f = useFmt()
  return (
    <section className="pb-4">
      <h2 className="type-h2 text-[var(--text-primary)] px-5 sm:px-8 pt-7">{heading}</h2>
      {sections.map(sec => (
        <div key={sec.capital} className="px-5 sm:px-8 pt-5">
          <h3 className="type-h3 text-[var(--text-primary)] pb-2 border-b border-[var(--border-default)]">
            {t(capitalLabelKey(sec.capital), { defaultValue: sec.capital })}
          </h3>
          {sec.subsections.map(sub => (
            <div key={sub.name} className="mt-4">
              <h4 className="text-caption font-semibold text-[var(--color-brand-strong)] mb-1">
                {t(subsectionLabelKey(sub.name), { defaultValue: sub.name })}
              </h4>
              <ul className="divide-y divide-[var(--border-subtle)]">
                {sub.rows.map(row => {
                  const dv = row.current
                  const active = dv && dv.id === activeId
                  return (
                    <li key={row.item.id} className="flex items-center justify-between gap-3 py-2.5">
                      <div className="min-w-0 flex-1">
                        <div className="type-small text-[var(--text-primary)]">{itemLabel(row.item, i18n.language)}</div>
                        <div className="text-caption text-[var(--text-tertiary)] mt-0.5">
                          <span className="font-mono">{row.item.gri_code}</span>
                          {row.item.scope_split ? ` · ${row.item.scope_split}` : ''}
                        </div>
                      </div>
                      {dv ? (
                        <button
                          type="button"
                          onClick={() => onOpen(dv, row.item)}
                          aria-pressed={!!active}
                          className={`group flex-shrink-0 h-10 px-3 inline-flex items-center gap-2.5 rounded-[var(--radius-md)] border transition-colors duration-micro focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] ${
                            active ? 'border-[var(--border-focus)] bg-[var(--color-brand-soft)]' : 'border-[var(--border-subtle)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)]'
                          }`}
                        >
                          <span className="tabular-nums font-semibold type-small text-[var(--text-primary)] whitespace-nowrap">
                            {f.number(dv.value)}{row.item.unit ? <span className="ml-1 font-normal text-caption text-[var(--text-tertiary)]">{f.unit(row.item.unit)}</span> : null}
                          </span>
                          <span className="hidden sm:inline-flex items-center gap-1 font-mono text-caption text-[var(--text-tertiary)] group-hover:text-[var(--text-secondary)]">
                            <Hash className="w-3 h-3" />{dv.value_hash ? truncateHash(dv.value_hash.replace(/^sha256:/, '')) : t('auditor.view.entities', { count: (dv as Approved).approvals?.length ?? 0 })}
                          </span>
                        </button>
                      ) : (
                        <span className="text-[var(--text-tertiary)] px-3 font-mono" aria-label={t('auditor.view.noValue')}>—</span>
                      )}
                    </li>
                  )
                })}
              </ul>
            </div>
          ))}
        </div>
      ))}
    </section>
  )
}

function TrailPanel({ panel, onClose, entities, year }: { panel: Exclude<Panel, null>; onClose: () => void; entities: OrgEntity[]; year: number }) {
  const { t, i18n } = useTranslation()
  const f = useFmt()
  const entityName = (id: string) => entities.find(e => e.id === id)?.name ?? id
  const allVerified = panel.kind === 'ready' && panel.lineage.length > 0 ? panel.lineage.every(l => l.verified) : null
  return (
    <>
      <header className="px-5 py-4 border-b border-[var(--border-subtle)] flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="font-mono text-caption font-semibold text-[var(--color-brand-strong)]">{panel.item.gri_code}</div>
          <h2 className="type-h3 text-[var(--text-primary)] mt-0.5">{itemLabel(panel.item, i18n.language)}</h2>
          <p className="text-caption text-[var(--text-tertiary)] mt-0.5">
            {t(capitalLabelKey(panel.item.section), { defaultValue: panel.item.section })} · {t(subsectionLabelKey(panel.item.subsection), { defaultValue: panel.item.subsection })}
          </p>
        </div>
        <button type="button" onClick={onClose} aria-label={t('common.close')} className="w-9 h-9 flex-shrink-0 rounded-[var(--radius-md)] inline-flex items-center justify-center text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)]">
          <X className="w-4 h-4" />
        </button>
      </header>

      <div className="px-5 py-4 border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)]">
        <div className="flex items-center justify-between gap-3">
          <span className="text-caption text-[var(--text-tertiary)]">{t('auditor.view.periodYear', { year })}</span>
          <StatusPill status="approved" size="sm" />
        </div>
        <div className="mt-1 flex items-baseline gap-2">
          <span className="type-figure text-[28px] leading-8 text-[var(--text-primary)]">{f.exact(panel.dv.value)}</span>
          {panel.item.unit && <span className="type-small text-[var(--text-tertiary)]">{f.unit(panel.item.unit)}</span>}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto">
        <div className="px-5 pt-4 flex items-center justify-between gap-3">
          <h3 className="text-caption font-semibold text-[var(--text-secondary)]">{t('auditor.view.lineage')}</h3>
          {allVerified != null && (
            allVerified
              ? <span className="inline-flex items-center gap-1.5 text-caption font-semibold text-[var(--status-success)]"><SealCheck size={16} />{t('auditor.view.hashVerified')}</span>
              : <StatusPill tone="danger" size="sm">{t('auditor.view.hashMismatch')}</StatusPill>
          )}
        </div>
        <AnimatePresence mode="wait" initial={false}>
          {panel.kind === 'loading' && (
            <motion.div key="l" exit={{ opacity: 0 }} className="p-5 space-y-4" role="status" aria-busy="true">
              {[0, 1, 2].map(i => <Skeleton key={i} height={52} rounded="lg" className="block" />)}
            </motion.div>
          )}
          {panel.kind === 'error' && (
            <motion.div key="e" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
              <EmptyState variant="error" density="compact" title={t('auditor.view.trailFailed')} detail={panel.error} />
            </motion.div>
          )}
          {panel.kind === 'ready' && (
            <motion.div key="r" className="p-5 pt-3 space-y-5">
              {panel.lineage.map(l => (
                <section key={l.approval.approvalId} className="space-y-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="type-small font-semibold text-[var(--text-primary)]">{entityName(l.approval.entityId)}</span>
                    <span className="tabular-nums type-small text-[var(--text-primary)]">{f.exact(l.approval.value)}</span>
                  </div>
                  <div className="text-caption text-[var(--text-tertiary)]">
                    {t('auditor.view.approvedBy', { name: l.approval.approvedByName ?? t('auditor.view.system'), at: f.dateTime(l.approval.approvedAt) })}
                  </div>
                  <div className="flex items-center gap-1.5 text-caption font-mono text-[var(--text-tertiary)] min-w-0" title={l.approval.contentHash}>
                    <Hash className="w-3 h-3 flex-shrink-0" aria-hidden />
                    <span className="truncate">{l.approval.contentHash.replace(/^sha256:/, '')}</span>
                    {!l.verified && <StatusPill tone="danger" size="sm">{t('auditor.view.hashMismatch')}</StatusPill>}
                  </div>
                  <ol className="pt-1">
                    {l.history.events.length === 0 && <li className="type-small text-[var(--text-tertiary)]">{t('auditor.view.noEvents')}</li>}
                    {l.history.events.map((ev, idx) => (
                      <motion.li
                        key={ev.id}
                        initial={{ opacity: 0, y: 4 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: dur.base, ease: ease.out, delay: staggerDelay(idx) }}
                        className="relative pl-6 pb-4 last:pb-0"
                      >
                        {idx < l.history.events.length - 1 && <span className="absolute left-[5px] top-4 bottom-0 w-px bg-[var(--border-default)]" aria-hidden />}
                        <span className="absolute left-0 top-1.5 w-[11px] h-[11px] rounded-full border-2 border-[var(--bg-primary)]" style={{ background: eventColor(ev.to) }} aria-hidden />
                        <span className="type-small font-semibold text-[var(--text-primary)]">
                          {ev.to && ev.from !== ev.to ? t(`workflowStatus.status.${ev.to}`, { defaultValue: ev.to }) : t(`auditor.event.${ev.kind ?? 'edit'}`, { defaultValue: ev.kind ?? ev.action })}
                        </span>
                        <div className="text-caption text-[var(--text-secondary)] mt-0.5">{ev.actor_name ?? ev.actor_email ?? t('auditor.view.system')}</div>
                        <div className="text-caption text-[var(--text-tertiary)]">{f.dateTime(ev.at)}</div>
                        {ev.comment && <p className="mt-1.5 p-2.5 rounded-[var(--radius-md)] bg-[var(--bg-secondary)] type-small text-[var(--text-secondary)]">{ev.comment}</p>}
                      </motion.li>
                    ))}
                  </ol>
                </section>
              ))}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </>
  )
}

function eventColor(to: string | null): string {
  if (to === 'approved') return 'var(--status-success)'
  if (to === 'rejected') return 'var(--status-danger)'
  if (to === 'submitted' || to === 'reviewed') return 'var(--status-info)'
  return 'var(--text-tertiary)'
}

function AuditorSkeleton() {
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_400px]">
      <div className="surface-paper p-8 space-y-4">
        <Skeleton height={28} width="50%" className="block" />
        <Skeleton height={14} width="80%" className="block" />
        {[0, 1, 2, 3, 4, 5].map(i => <Skeleton key={i} height={40} className="block" />)}
      </div>
      <div className="hidden lg:block"><Skeleton height={360} rounded="lg" className="block" /></div>
    </div>
  )
}
