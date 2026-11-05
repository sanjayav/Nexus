import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Building2, Factory, Landmark, Pencil, Plus, Trash2, X, Check } from 'lucide-react'
import { orgStore, type OrgEntity, type EntityType } from '../../../lib/orgStore'
import { Button, EmptyState, Input, StateBoundary, SkeletonLines, notify, useConfirm } from '../../../ui'
import StepFrame from '../components/StepFrame'
import type { StepProps } from './types'

/**
 * Step 2 — 组织架构: 集团 → 二级单位 → 基地. Edits go straight to /api/org
 * (add-entity / update-entity / remove-entity), which enforces the tree shape
 * and refuses to delete a unit that already has assignments.
 */
const ICON: Record<string, typeof Building2> = { group: Landmark, subsidiary: Building2, business_unit: Building2, plant: Factory, office: Building2 }
const CHILD_TYPE: Partial<Record<EntityType, EntityType>> = { group: 'subsidiary', subsidiary: 'plant', business_unit: 'plant' }

export default function EntitiesStep({ state, index, total, onBack, goTo, refresh }: StepProps) {
  const { t } = useTranslation()
  const confirm = useConfirm()
  const [entities, setEntities] = useState<OrgEntity[] | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [adding, setAdding] = useState<string | null>(null)
  const [editing, setEditing] = useState<string | null>(null)

  const load = useCallback(async () => {
    setError(null)
    try { setEntities(await orgStore.listEntities()) } catch (e) { setError(e) }
  }, [])
  useEffect(() => { void load() }, [load])

  const children = useMemo(() => {
    const m = new Map<string | null, OrgEntity[]>()
    for (const e of entities ?? []) m.set(e.parentId, [...(m.get(e.parentId) ?? []), e])
    return m
  }, [entities])
  const roots = children.get(null) ?? []
  const units = (entities ?? []).filter(e => e.parentId !== null).length
  const step = state.steps.find(s => s.key === 'entities')

  const after = async () => { await load(); await refresh() }

  async function remove(e: OrgEntity) {
    const ok = await confirm({
      title: t('setup.entities.removeConfirm', { name: e.name }),
      description: t('setup.entities.removeBody'),
      confirmLabel: t('setup.entities.remove'),
      tone: 'destructive',
    })
    if (!ok) return
    try {
      await orgStore.removeEntity(e.id)
      await after()
    } catch (err) {
      notify.error(/assignments/i.test(err instanceof Error ? err.message : '') ? t('setup.entities.inUse') : t('setup.errors.save'))
    }
  }

  const renderNode = (e: OrgEntity, depth: number) => {
    const Icon = ICON[e.type] ?? Building2
    const kids = children.get(e.id) ?? []
    const childType = CHILD_TYPE[e.type]
    return (
      <li key={e.id}>
        <div className="group flex items-center gap-2 rounded-[var(--radius-md)] px-2 py-2 hover:bg-[var(--bg-hover)]" style={{ paddingLeft: 8 + depth * 20 }}>
          <Icon className="h-4 w-4 flex-shrink-0 text-[var(--text-tertiary)]" aria-hidden />
          {editing === e.id ? (
            <EntityForm
              initial={e}
              type={e.type}
              onCancel={() => setEditing(null)}
              onSubmit={async v => { await orgStore.updateEntity(e.id, v); setEditing(null); await after() }}
            />
          ) : (
            <>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-small font-medium text-[var(--text-primary)]">{e.name}</span>
                <span className="block text-caption text-[var(--text-tertiary)]">
                  {[t(`setup.entities.levels.${e.type}`, { defaultValue: e.type }), e.equity != null ? t('setup.entities.equityValue', { value: e.equity }) : null, e.includedFrom ? t('setup.entities.includedFromValue', { date: e.includedFrom }) : null].filter(Boolean).join(' · ')}
                </span>
              </span>
              <button type="button" className="btn-ghost h-8 w-8 !p-0 opacity-70 group-hover:opacity-100" onClick={() => setEditing(e.id)} aria-label={t('setup.entities.rename', { name: e.name })}>
                <Pencil className="h-3.5 w-3.5" aria-hidden />
              </button>
              {e.parentId !== null && (
                <button type="button" className="btn-ghost h-8 w-8 !p-0 opacity-70 group-hover:opacity-100" onClick={() => void remove(e)} aria-label={t('setup.entities.removeLabel', { name: e.name })}>
                  <Trash2 className="h-3.5 w-3.5" aria-hidden />
                </button>
              )}
            </>
          )}
        </div>
        {(kids.length > 0 || adding === e.id) && (
          <ul>
            {kids.map(k => renderNode(k, depth + 1))}
          </ul>
        )}
        {childType && (
          adding === e.id ? (
            <div style={{ paddingLeft: 28 + depth * 20 }} className="py-1.5 pr-2">
              <EntityForm
                type={childType}
                onCancel={() => setAdding(null)}
                onSubmit={async v => { await orgStore.addEntity({ ...v, parentId: e.id, type: childType }); setAdding(null); await after() }}
              />
            </div>
          ) : (
            <div style={{ paddingLeft: 28 + depth * 20 }} className="py-0.5">
              <button type="button" className="inline-flex h-9 items-center gap-1.5 rounded-md px-2 text-small font-medium text-[var(--text-link)] hover:underline" onClick={() => { setAdding(e.id); setEditing(null) }}>
                <Plus className="h-3.5 w-3.5" aria-hidden /> {childType === 'subsidiary' ? t('setup.entities.addUnit') : t('setup.entities.addSite')}
              </button>
            </div>
          )
        )}
      </li>
    )
  }

  return (
    <StepFrame
      index={index}
      total={total}
      title={t('setup.steps.entities.title')}
      description={t('setup.steps.entities.description')}
      onBack={onBack}
      blockedReason={step?.done ? null : t('setup.entities.needUnit')}
      primary={{ label: t('setup.actions.next'), onClick: () => goTo('period'), disabled: !step?.done, testId: 'setup-entities-next' }}
      aside={<span className="text-caption text-[var(--text-tertiary)]">{t('setup.entities.count', { count: units })}</span>}
    >
      <StateBoundary loading={entities === null && !error} error={error} onRetry={() => void load()} skeleton={<SkeletonLines lines={5} />}>
        {() => roots.length === 0 ? (
          <EmptyState title={t('setup.entities.emptyTitle')} body={t('setup.entities.emptyBody')} art="setup" framed />
        ) : (
          <ul aria-label={t('setup.steps.entities.title')} className="rounded-[var(--radius-lg)] border border-[var(--border-subtle)] p-1.5">
            {roots.map(r => renderNode(r, 0))}
          </ul>
        )}
      </StateBoundary>
    </StepFrame>
  )
}

function EntityForm({ initial, type, onSubmit, onCancel }: {
  initial?: OrgEntity
  type: EntityType
  onSubmit: (v: { name: string; equity?: number; includedFrom?: string }) => Promise<void>
  onCancel: () => void
}) {
  const { t } = useTranslation()
  const [name, setName] = useState(initial?.name ?? '')
  const [equity, setEquity] = useState(initial?.equity != null ? String(initial.equity) : '')
  const [includedFrom, setIncludedFrom] = useState(initial?.includedFrom ?? '')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const unit = type === 'subsidiary' || type === 'business_unit'
  const eq = equity.trim() === '' ? undefined : Number(equity)
  const eqInvalid = eq !== undefined && (!Number.isFinite(eq) || eq < 0 || eq > 100)

  async function submit(ev: FormEvent) {
    ev.preventDefault()
    if (!name.trim() || eqInvalid) { setErr(!name.trim() ? t('setup.entities.nameRequired') : t('setup.entities.equityInvalid')); return }
    setBusy(true)
    setErr(null)
    try {
      await onSubmit({ name: name.trim(), equity: unit ? eq : undefined, includedFrom: unit && includedFrom ? includedFrom : undefined })
    } catch {
      setErr(t('setup.errors.save'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="flex w-full flex-wrap items-end gap-2" aria-label={initial ? t('setup.entities.renameForm') : unit ? t('setup.entities.addUnit') : t('setup.entities.addSite')}>
      <Input
        label={unit ? t('setup.entities.unitName') : type === 'group' ? t('setup.entities.groupName') : t('setup.entities.siteName')}
        value={name}
        onChange={e => setName(e.target.value)}
        className="min-w-[180px] flex-1"
        autoFocus
      />
      {unit && (
        <>
          <Input label={t('setup.entities.equity')} value={equity} onChange={e => setEquity(e.target.value)} inputMode="decimal" className="w-[120px]" error={eqInvalid ? t('setup.entities.equityInvalid') : undefined} />
          <Input label={t('setup.entities.includedFrom')} type="date" value={includedFrom} onChange={e => setIncludedFrom(e.target.value)} className="w-[170px]" />
        </>
      )}
      <div className="flex gap-1.5 pb-0.5">
        <Button type="submit" size="sm" loading={busy} icon={<Check className="h-3.5 w-3.5" aria-hidden />}>{t('setup.entities.save')}</Button>
        <Button type="button" size="sm" variant="ghost" onClick={onCancel} icon={<X className="h-3.5 w-3.5" aria-hidden />}>{t('setup.entities.cancel')}</Button>
      </div>
      {err && <p role="alert" className="w-full text-caption text-[var(--status-danger)]">{err}</p>}
    </form>
  )
}
