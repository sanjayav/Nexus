import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { QuestionAssignment } from '../../../../lib/api/assignments'
import type { OrgEntity } from '../../../../lib/api/org'
import { useFmt } from '../../../../lib/fmt'
import { EmptyState } from '../../../../ui'
import { bucketOf, type StatusBucket } from '../model'

const W = 960
const H = 460
const CX = W / 2
const CY = H / 2
const RING = 110
const R = 22

interface NetNode extends StatusBucket {
  id: string
  name: string
  type: string
  depth: number
  x: number
  y: number
  r: number
}

/**
 * Radial tree: the root in the centre, each level of the hierarchy on its own
 * (elliptical) ring, and every subtree given an arc proportional to its
 * leaves so children sit next to their parent.
 */
function layout(entities: OrgEntity[], assignments: QuestionAssignment[]) {
  const byParent = new Map<string | null, OrgEntity[]>()
  for (const e of entities) {
    const list = byParent.get(e.parentId ?? null) ?? []
    list.push(e)
    byParent.set(e.parentId ?? null, list)
  }
  const leaves = new Map<string, number>()
  const countLeaves = (id: string): number => {
    const kids = byParent.get(id) ?? []
    const n = kids.length === 0 ? 1 : kids.reduce((sum, c) => sum + countLeaves(c.id), 0)
    leaves.set(id, n)
    return n
  }
  const roots = byParent.get(null) ?? []
  const totalLeaves = roots.reduce((sum, r) => sum + countLeaves(r.id), 0) || 1

  const placed: Array<{ e: OrgEntity; depth: number; angle: number; ids: Set<string> }> = []
  const place = (e: OrgEntity, depth: number, from: number, to: number): Set<string> => {
    const ids = new Set([e.id])
    let cursor = from
    for (const c of byParent.get(e.id) ?? []) {
      const span = ((to - from) * (leaves.get(c.id) ?? 1)) / (leaves.get(e.id) ?? 1)
      for (const id of place(c, depth + 1, cursor, cursor + span)) ids.add(id)
      cursor += span
    }
    placed.push({ e, depth, angle: (from + to) / 2, ids })
    return ids
  }
  // One root sits in the centre; several roots share the first ring.
  const single = roots.length === 1
  let cursor = -Math.PI / 2
  for (const r of roots) {
    const span = (2 * Math.PI * (leaves.get(r.id) ?? 1)) / totalLeaves
    place(r, single ? 0 : 1, cursor, cursor + span)
    cursor += span
  }
  const maxDepth = Math.max(1, ...placed.map((p) => p.depth))
  const rx = Math.min(RING * 1.6, (W / 2 - 150) / maxDepth)
  const ry = Math.min(RING, (H / 2 - 44) / maxDepth)
  const nodes: NetNode[] = placed.map(({ e, depth, angle, ids }) => ({
    id: e.id,
    name: e.name,
    type: e.type,
    depth,
    x: depth === 0 ? CX : CX + Math.cos(angle) * rx * depth,
    y: depth === 0 ? CY : CY + Math.sin(angle) * ry * depth,
    r: depth === 0 ? R + 4 : R,
    ...bucketOf(assignments.filter((a) => ids.has(a.entityId))),
  }))
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const edges = entities.flatMap((e) => {
    const from = e.parentId ? byId.get(e.parentId) : undefined
    const to = byId.get(e.id)
    return from && to ? [{ from, to }] : []
  })
  return { nodes, edges }
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 2)}…` : s)

/** The org as a graph: each node's ring shows its approved share. Hover for detail. */
export default function NetworkView({
  assignments,
  entities,
}: {
  assignments: QuestionAssignment[]
  entities: OrgEntity[]
}) {
  const { t } = useTranslation()
  const [hoverId, setHoverId] = useState<string | null>(null)
  const { nodes, edges } = useMemo(() => layout(entities, assignments), [entities, assignments])

  if (nodes.length === 0) return <EmptyState art="setup" title={t('assignments.network.empty')} framed />
  const hovered = hoverId ? (nodes.find((n) => n.id === hoverId) ?? null) : null
  const typeLabel = (type: string) => t(`assignments.entityType.${type}`, { defaultValue: type })

  return (
    <div className="surface-paper overflow-hidden">
      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-3 text-caption text-[var(--text-tertiary)]">
        <span>{t('assignments.network.nodesLinks', { nodes: nodes.length, links: edges.length })}</span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="h-2 w-2 rounded-full bg-[var(--color-signal)]" />
          {t('assignments.network.ringLegend')}
        </span>
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="block h-[460px] w-full"
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label={t('assignments.view.network')}
      >
        {edges.map(({ from, to }) => {
          const dx = to.x - from.x,
            dy = to.y - from.y
          const len = Math.max(1, Math.hypot(dx, dy))
          const ux = dx / len,
            uy = dy / len
          const on = hoverId === to.id || hoverId === from.id
          return (
            <line
              key={to.id}
              x1={from.x + ux * from.r}
              y1={from.y + uy * from.r}
              x2={to.x - ux * (to.r + 4)}
              y2={to.y - uy * (to.r + 4)}
              stroke={on ? 'var(--color-brand)' : 'var(--border-default)'}
              strokeWidth={on ? 1.25 : 1}
              className="transition-[stroke] duration-fast"
            />
          )
        })}
        {nodes.map((n) => (
          <Node
            key={n.id}
            n={n}
            hovered={hoverId === n.id}
            onHover={setHoverId}
            typeLabel={typeLabel(n.type)}
            rootLabel={t('assignments.network.orgRoot')}
          />
        ))}
      </svg>
      <div className="flex min-h-[56px] items-center border-t border-[var(--border-subtle)] px-5 py-3">
        {hovered ? (
          <HoverDetail n={hovered} typeLabel={typeLabel(hovered.type)} />
        ) : (
          <span className="text-caption text-[var(--text-tertiary)]">{t('assignments.network.hoverHint')}</span>
        )}
      </div>
    </div>
  )
}

function Node({
  n,
  hovered,
  onHover,
  typeLabel,
  rootLabel,
}: {
  n: NetNode
  hovered: boolean
  onHover: (id: string | null) => void
  typeLabel: string
  rootLabel: string
}) {
  const root = n.depth === 0
  const ring = n.r + 4
  const circ = 2 * Math.PI * ring
  const share = n.total === 0 ? 0 : n.approved / n.total
  // Labels sit outside the ring, pointing away from the centre.
  const vx = n.x - CX,
    vy = n.y - CY
  const mag = Math.hypot(vx, vy)
  const ux = mag === 0 ? 0 : vx / mag
  const uy = mag === 0 ? 1 : vy / mag
  const dist = root ? n.r + 18 : n.r + 22
  const lx = root ? n.x : n.x + ux * dist
  const ly = root ? n.y + dist : n.y + uy * dist
  const anchor = root || Math.abs(ux) < 0.35 ? 'middle' : ux > 0 ? 'start' : 'end'
  const sub = n.total === 0 ? (root ? rootLabel : typeLabel) : `${n.approved}/${n.total}`

  return (
    <g onMouseEnter={() => onHover(n.id)} onMouseLeave={() => onHover(null)} className="cursor-pointer">
      {hovered && (
        <circle
          cx={n.x}
          cy={n.y}
          r={n.r + 8}
          fill="none"
          stroke="var(--color-brand)"
          strokeOpacity={0.15}
          strokeWidth={8}
        />
      )}
      <circle
        cx={n.x}
        cy={n.y}
        r={n.r}
        fill={root ? 'var(--btn-primary-bg)' : 'var(--bg-primary)'}
        stroke={root ? 'none' : hovered ? 'var(--color-brand)' : 'var(--border-strong)'}
        strokeWidth={hovered ? 1.5 : 1}
      />
      {n.total > 0 && !root && (
        <circle
          cx={n.x}
          cy={n.y}
          r={ring}
          fill="none"
          stroke="var(--color-signal)"
          strokeWidth={2}
          strokeLinecap="round"
          strokeDasharray={`${share * circ} ${circ}`}
          transform={`rotate(-90 ${n.x} ${n.y})`}
        />
      )}
      {root && n.total > 0 && (
        <text
          x={n.x}
          y={n.y}
          textAnchor="middle"
          dominantBaseline="central"
          fontSize={11}
          fontWeight={600}
          fill="var(--btn-primary-fg)"
          className="tabular-nums"
        >
          {Math.round(share * 100)}%
        </text>
      )}
      <g pointerEvents="none">
        <text
          x={lx}
          y={ly}
          textAnchor={anchor}
          dominantBaseline="central"
          fontSize={root ? 12 : 11}
          fontWeight={600}
          fill="var(--text-primary)"
        >
          {clip(n.name, root ? 22 : 20)}
        </text>
        <text
          x={lx}
          y={ly + 13}
          textAnchor={anchor}
          dominantBaseline="central"
          fontSize={10}
          fill="var(--text-tertiary)"
          className="tabular-nums"
        >
          {sub}
        </text>
      </g>
    </g>
  )
}

function HoverDetail({ n, typeLabel }: { n: NetNode; typeLabel: string }) {
  const { t } = useTranslation()
  const f = useFmt()
  return (
    <div className="flex flex-wrap items-center gap-5">
      <div>
        <div className="text-small font-medium text-[var(--text-primary)]">{n.name}</div>
        <div className="text-caption text-[var(--text-tertiary)]">{typeLabel}</div>
      </div>
      <span aria-hidden className="h-8 w-px bg-[var(--border-subtle)]" />
      <div className="flex flex-wrap items-center gap-4 text-caption tabular-nums text-[var(--text-secondary)]">
        <span>{t('assignments.counts.approved', { count: n.approved })}</span>
        <span>{t('assignments.counts.inReview', { count: n.inReview })}</span>
        <span>{t('assignments.counts.open', { count: n.open })}</span>
        {n.rejected > 0 && (
          <span className="text-[var(--status-danger)]">{t('assignments.counts.rejected', { count: n.rejected })}</span>
        )}
      </div>
      <span aria-hidden className="h-8 w-px bg-[var(--border-subtle)]" />
      <div className="type-h3 tabular-nums text-[var(--text-primary)]">
        {n.total === 0 ? '—' : f.percent(n.approved / n.total, { ratio: true })}
      </div>
    </div>
  )
}
