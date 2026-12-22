import { useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { useTranslation } from 'react-i18next'
import { ChevronRight } from 'lucide-react'
import type { QuestionAssignment } from '../../../../lib/api/assignments'
import { orgApi, type OrgEntity } from '../../../../lib/api/org'
import { itemLabel } from '../../../../lib/itemLabel'
import { useFmt } from '../../../../lib/fmt'
import { Avatar, EmptyState, SplitBar, StatusPill } from '../../../../ui'
import { collapseMotion } from '../../../../ui/motion'
import { bucketOf, isOverdue, type StatusBucket } from '../model'

const INDENT = 20

interface TreeCtx {
  byParent: Map<string | null, OrgEntity[]>
  byEntity: Map<string, QuestionAssignment[]>
  entities: OrgEntity[]
  onOpen: (a: QuestionAssignment) => void
}

/** The entity hierarchy with each subtree's progress; assignments sit under their entity. */
export default function TreeView({
  assignments,
  entities,
  onOpen,
}: {
  assignments: QuestionAssignment[]
  entities: OrgEntity[]
  onOpen: (a: QuestionAssignment) => void
}) {
  const { t } = useTranslation()
  const ctx = useMemo<TreeCtx>(() => {
    const byParent = new Map<string | null, OrgEntity[]>()
    for (const e of entities) {
      const list = byParent.get(e.parentId ?? null) ?? []
      list.push(e)
      byParent.set(e.parentId ?? null, list)
    }
    const byEntity = new Map<string, QuestionAssignment[]>()
    for (const a of assignments) {
      const list = byEntity.get(a.entityId) ?? []
      list.push(a)
      byEntity.set(a.entityId, list)
    }
    return { byParent, byEntity, entities, onOpen }
  }, [entities, assignments, onOpen])

  const roots = ctx.byParent.get(null) ?? []
  if (roots.length === 0) {
    return <EmptyState art="setup" title={t('assignments.tree.empty')} framed />
  }
  return (
    <div className="surface-paper p-2">
      {roots.map((e) => (
        <EntityNode key={e.id} entity={e} depth={0} ctx={ctx} />
      ))}
    </div>
  )
}

function Distribution({ b }: { b: StatusBucket }) {
  const { t } = useTranslation()
  return (
    <SplitBar
      className="w-[140px]"
      height={6}
      total={b.total || 1}
      aria-label={[
        t('assignments.counts.approved', { count: b.approved }),
        t('assignments.counts.inReview', { count: b.inReview }),
        t('assignments.counts.open', { count: b.open }),
        t('assignments.counts.rejected', { count: b.rejected }),
      ].join(' · ')}
      segments={[
        { id: 'approved', value: b.approved, color: 'var(--status-success)' },
        { id: 'review', value: b.inReview, color: 'var(--status-info)' },
        { id: 'open', value: b.open, color: 'var(--status-warning)' },
        { id: 'rejected', value: b.rejected, color: 'var(--status-danger)' },
      ]}
    />
  )
}

function EntityNode({ entity, depth, ctx }: { entity: OrgEntity; depth: number; ctx: TreeCtx }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(depth < 2)
  const children = ctx.byParent.get(entity.id) ?? []
  const direct = ctx.byEntity.get(entity.id) ?? []
  const subtree = useMemo(
    () => orgApi.descendantIds(ctx.entities, entity.id).flatMap((id) => ctx.byEntity.get(id) ?? []),
    [ctx, entity.id],
  )
  const b = bucketOf(subtree)
  const pct = b.total === 0 ? null : Math.round((b.approved / b.total) * 100)
  const expandable = children.length > 0 || direct.length > 0

  return (
    <div>
      <button
        type="button"
        onClick={() => expandable && setOpen((o) => !o)}
        aria-expanded={expandable ? open : undefined}
        disabled={!expandable}
        style={{ paddingLeft: 8 + depth * INDENT }}
        className="flex w-full items-center gap-3 rounded-[var(--radius-md)] py-2 pr-3 text-left transition-colors duration-micro hover:bg-[var(--bg-hover)] disabled:cursor-default"
      >
        <ChevronRight
          aria-hidden
          className={`h-3.5 w-3.5 flex-shrink-0 text-[var(--text-tertiary)] transition-transform duration-fast ${open ? 'rotate-90' : ''} ${expandable ? '' : 'invisible'}`}
        />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <span className="truncate text-small font-medium text-[var(--text-primary)]">{entity.name}</span>
            <span className="whitespace-nowrap text-caption text-[var(--text-tertiary)]">
              {t(`assignments.entityType.${entity.type}`, { defaultValue: entity.type })}
              {entity.country ? ` · ${entity.country}` : ''}
            </span>
          </span>
        </span>
        <span className="hidden flex-shrink-0 sm:block">
          <Distribution b={b} />
        </span>
        <span className="w-[88px] flex-shrink-0 text-right text-caption tabular-nums text-[var(--text-tertiary)]">
          {pct === null ? '—' : t('assignments.tree.approvedOf', { approved: b.approved, total: b.total })}
        </span>
      </button>
      <AnimatePresence initial={false}>
        {open && expandable && (
          <motion.div key="children" {...collapseMotion}>
            {direct.map((a) => (
              <AssignmentLeaf key={a.id} a={a} depth={depth + 1} onOpen={ctx.onOpen} />
            ))}
            {children.map((c) => (
              <EntityNode key={c.id} entity={c} depth={depth + 1} ctx={ctx} />
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function AssignmentLeaf({
  a,
  depth,
  onOpen,
}: {
  a: QuestionAssignment
  depth: number
  onOpen: (a: QuestionAssignment) => void
}) {
  const { i18n } = useTranslation()
  const f = useFmt()
  const overdue = isOverdue(a)
  return (
    <button
      type="button"
      onClick={() => onOpen(a)}
      style={{ paddingLeft: 8 + depth * INDENT + 22 }}
      className="flex w-full items-center gap-3 rounded-[var(--radius-md)] py-1.5 pr-3 text-left transition-colors duration-micro hover:bg-[var(--bg-hover)]"
    >
      <span className="font-mono text-caption text-[var(--text-tertiary)] whitespace-nowrap">{a.gri_code}</span>
      <span className="min-w-0 flex-1 truncate text-small text-[var(--text-primary)]">
        {itemLabel(a, i18n.language)}
      </span>
      <span className="hidden items-center gap-1.5 sm:inline-flex">
        <Avatar name={a.assigneeName} size="xs" />
        <span className="max-w-[112px] truncate text-caption text-[var(--text-secondary)]">{a.assigneeName}</span>
      </span>
      <span
        className={`hidden w-[72px] text-right text-caption tabular-nums sm:block ${overdue ? 'font-medium text-[var(--status-danger)]' : 'text-[var(--text-tertiary)]'}`}
      >
        {a.due_date ? f.date(a.due_date, { style: 'short' }) : ''}
      </span>
      <StatusPill status={a.status} size="sm" />
    </button>
  )
}
