import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Building2, Factory, Landmark, Pencil, Plus, Trash2 } from 'lucide-react'
import type { EntityType, OrgEntity } from '../../../lib/api/org'
import { errorCode } from '../../../lib/http/client'
import { useEntities } from '../../../lib/queries'
import { EmptyState, IconButton, notify, SkeletonLines, StateBoundary, Tooltip, useConfirm } from '../../../ui'
import { useAddEntity, useRemoveEntity, useUpdateEntity } from '../queries'
import EntityForm from './EntityForm'
import StepFrame from '../../../components/StepFrame'
import type { StepProps } from './types'

/**
 * Step 2 — 组织架构: 集团 → 二级单位 → 基地. Edits go straight to /api/org
 * (add-entity / update-entity / remove-entity), which enforces the tree shape
 * and refuses to delete a unit that already has assignments.
 */
const ICON: Record<string, typeof Building2> = {
  group: Landmark,
  subsidiary: Building2,
  business_unit: Building2,
  plant: Factory,
  office: Building2,
}
const CHILD_TYPE: Partial<Record<EntityType, EntityType>> = {
  group: 'subsidiary',
  subsidiary: 'plant',
  business_unit: 'plant',
}

export default function EntitiesStep({ state, index, total, onBack, goTo }: StepProps) {
  const { t } = useTranslation()
  const confirm = useConfirm()
  const q = useEntities()
  const entities = q.data
  const add = useAddEntity()
  const update = useUpdateEntity()
  const removeEntity = useRemoveEntity()
  const [adding, setAdding] = useState<string | null>(null)
  const [editing, setEditing] = useState<string | null>(null)

  const children = useMemo(() => {
    const m = new Map<string | null, OrgEntity[]>()
    for (const e of entities ?? []) m.set(e.parentId, [...(m.get(e.parentId) ?? []), e])
    return m
  }, [entities])
  const roots = children.get(null) ?? []
  const units = (entities ?? []).filter((e) => e.parentId !== null).length
  const step = state.steps.find((s) => s.key === 'entities')

  async function remove(e: OrgEntity) {
    const ok = await confirm({
      title: t('setup.entities.removeConfirm', { name: e.name }),
      description: t('setup.entities.removeBody'),
      confirmLabel: t('setup.entities.remove'),
      tone: 'destructive',
    })
    if (!ok) return
    try {
      await removeEntity.mutateAsync(e.id)
    } catch (err) {
      notify.error(errorCode(err) === 'entity_in_use' ? t('setup.entities.inUse') : t('setup.errors.save'))
    }
  }

  const renderNode = (e: OrgEntity, depth: number) => {
    const Icon = ICON[e.type] ?? Building2
    const kids = children.get(e.id) ?? []
    const childType = CHILD_TYPE[e.type]
    return (
      <li key={e.id}>
        <div
          className="group flex items-center gap-2 rounded-[var(--radius-md)] px-2 py-2 hover:bg-[var(--bg-hover)]"
          style={{ paddingLeft: 8 + depth * 20 }}
        >
          <Icon className="h-4 w-4 flex-shrink-0 text-[var(--text-tertiary)]" aria-hidden />
          {editing === e.id ? (
            <EntityForm
              initial={e}
              type={e.type}
              onCancel={() => setEditing(null)}
              onSubmit={async (v) => {
                await update.mutateAsync({ id: e.id, patch: v })
                setEditing(null)
              }}
            />
          ) : (
            <>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-small font-medium text-[var(--text-primary)]">{e.name}</span>
                <span className="block text-caption text-[var(--text-tertiary)]">
                  {[
                    t(`setup.entities.levels.${e.type}`, { defaultValue: e.type }),
                    e.equity != null ? t('setup.entities.equityValue', { value: e.equity }) : null,
                    e.includedFrom ? t('setup.entities.includedFromValue', { date: e.includedFrom }) : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </span>
              <Tooltip content={t('setup.entities.rename', { name: e.name })}>
                <IconButton
                  reveal="dim"
                  label={t('setup.entities.rename', { name: e.name })}
                  icon={<Pencil aria-hidden />}
                  onClick={() => setEditing(e.id)}
                />
              </Tooltip>
              {e.parentId !== null && (
                <Tooltip content={t('setup.entities.removeLabel', { name: e.name })}>
                  <IconButton
                    reveal="dim"
                    tone="danger"
                    label={t('setup.entities.removeLabel', { name: e.name })}
                    icon={<Trash2 aria-hidden />}
                    onClick={() => void remove(e)}
                  />
                </Tooltip>
              )}
            </>
          )}
        </div>
        {(kids.length > 0 || adding === e.id) && <ul>{kids.map((k) => renderNode(k, depth + 1))}</ul>}
        {childType &&
          (adding === e.id ? (
            <div style={{ paddingLeft: 28 + depth * 20 }} className="py-1.5 pr-2">
              <EntityForm
                type={childType}
                onCancel={() => setAdding(null)}
                onSubmit={async (v) => {
                  await add.mutateAsync({ ...v, parentId: e.id, type: childType })
                  setAdding(null)
                }}
              />
            </div>
          ) : (
            <div style={{ paddingLeft: 28 + depth * 20 }} className="py-0.5">
              <button
                type="button"
                className="inline-flex h-8 items-center gap-1.5 rounded-[var(--radius-md)] px-2 text-small font-medium text-[var(--text-link)] hover:bg-[var(--bg-hover)]"
                onClick={() => {
                  setAdding(e.id)
                  setEditing(null)
                }}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden />{' '}
                {childType === 'subsidiary' ? t('setup.entities.addUnit') : t('setup.entities.addSite')}
              </button>
            </div>
          ))}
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
      primary={{
        label: t('setup.actions.next'),
        onClick: () => goTo('period'),
        disabled: !step?.done,
        testId: 'setup-entities-next',
      }}
      aside={
        <span className="text-caption text-[var(--text-tertiary)]">{t('setup.entities.count', { count: units })}</span>
      }
    >
      <StateBoundary
        loading={q.isPending}
        error={q.error}
        onRetry={() => void q.refetch()}
        skeleton={<SkeletonLines lines={5} />}
      >
        {() =>
          roots.length === 0 ? (
            <EmptyState
              title={t('setup.entities.emptyTitle')}
              body={t('setup.entities.emptyBody')}
              art="setup"
              framed
            />
          ) : (
            <ul
              aria-label={t('setup.steps.entities.title')}
              className="rounded-[var(--radius-lg)] border border-[var(--border-subtle)] p-1.5"
            >
              {roots.map((r) => renderNode(r, 0))}
            </ul>
          )
        }
      </StateBoundary>
    </StepFrame>
  )
}
