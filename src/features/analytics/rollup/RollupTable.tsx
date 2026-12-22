import { ChevronRight, Building2, Factory, Globe2, Landmark } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { OrgEntity } from '../../../lib/api/org'
import type { RollupNode } from '../../../lib/rollup'
import { useFmt } from '../../../lib/fmt'
import { SplitBar, StatusPill, Table, TableFrame, Td, Th, Tr } from '../../../ui'
import { shareOf } from './model'

const TYPE_ICON: Record<OrgEntity['type'], typeof Landmark> = {
  group: Landmark,
  business_unit: Globe2,
  subsidiary: Building2,
  plant: Factory,
  office: Building2,
}

/**
 * Group → unit → site as an indented table: each entity's own figure, its
 * consolidated value (children added, equity applied), share of the group
 * and approval progress. Numbers are exact, right-aligned and tabular.
 */
export default function RollupTable({
  root,
  expanded,
  onToggle,
}: {
  root: RollupNode
  expanded: ReadonlySet<string>
  onToggle: (id: string) => void
}) {
  const { t } = useTranslation()
  return (
    <TableFrame footer={<p className="text-caption text-[var(--text-tertiary)]">{t('rollup.table.footnote')}</p>}>
      <Table aria-label={t('rollup.table.aria')}>
        <thead>
          <tr>
            <Th>{t('rollup.table.entity')}</Th>
            <Th numeric className="hidden md:table-cell">
              {t('rollup.table.reported')}
            </Th>
            <Th numeric>{t('rollup.table.consolidated')}</Th>
            <Th numeric className="hidden md:table-cell">
              {t('rollup.table.share')}
            </Th>
            <Th className="hidden w-40 sm:table-cell">{t('rollup.table.approval')}</Th>
          </tr>
        </thead>
        <tbody>
          <Rows node={root} root={root} depth={0} expanded={expanded} onToggle={onToggle} />
        </tbody>
      </Table>
    </TableFrame>
  )
}

function Rows({
  node,
  root,
  depth,
  expanded,
  onToggle,
}: {
  node: RollupNode
  root: RollupNode
  depth: number
  expanded: ReadonlySet<string>
  onToggle: (id: string) => void
}) {
  const { t } = useTranslation()
  const f = useFmt()
  const isRoot = depth === 0
  const open = expanded.has(node.entity.id)
  const Icon = TYPE_ICON[node.entity.type]
  const share = shareOf(node, root)
  const done = node.assigned > 0 && node.approved === node.assigned

  return (
    <>
      <Tr className={isRoot ? 'bg-[var(--bg-secondary)]' : undefined}>
        <Td>
          <div className="flex min-w-0 items-center gap-2" style={{ paddingLeft: depth * 16 }}>
            {node.children.length > 0 ? (
              <button
                type="button"
                onClick={() => onToggle(node.entity.id)}
                aria-expanded={open}
                aria-label={t(open ? 'rollup.table.collapse' : 'rollup.table.expand', { name: node.entity.name })}
                className="pressable -ml-1 flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-tertiary)] hover:bg-[var(--bg-tertiary)] hover:text-[var(--text-primary)]"
              >
                <ChevronRight
                  className={`h-4 w-4 transition-transform duration-fast ease-out ${open ? 'rotate-90' : ''}`}
                />
              </button>
            ) : (
              <span className="-ml-1 w-7 flex-shrink-0" aria-hidden />
            )}
            <span
              className={`hidden h-7 w-7 flex-shrink-0 items-center justify-center rounded-[var(--radius-sm)] sm:flex ${isRoot ? 'bg-[var(--bg-inverse)] text-[var(--text-inverse)]' : 'bg-[var(--bg-tertiary)] text-[var(--text-secondary)]'}`}
              aria-hidden
            >
              <Icon className="h-3.5 w-3.5" />
            </span>
            <div className="min-w-0">
              <div
                className={`break-words text-small text-[var(--text-primary)] ${isRoot ? 'font-semibold' : 'font-medium'}`}
              >
                {node.entity.name}
              </div>
              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-caption text-[var(--text-tertiary)]">
                <span className="whitespace-nowrap">
                  {t(`rollup.entityType.${node.entity.type}`, { defaultValue: node.entity.type.replace('_', ' ') })}
                </span>
                {node.entity.equity != null && node.entity.equity < 100 && (
                  <StatusPill tone="warning" size="sm">
                    {t('rollup.equity', { equity: node.entity.equity })}
                  </StatusPill>
                )}
              </div>
            </div>
          </div>
        </Td>
        <Td numeric muted className="hidden md:table-cell">
          {node.plantValue != null ? f.exact(node.plantValue) : '—'}
        </Td>
        <Td numeric className={isRoot ? 'font-semibold' : undefined}>
          {node.cumulative != null ? (
            <>
              {f.exact(node.cumulative)}
              {node.unit && (
                <span className="ml-1 hidden text-caption font-normal text-[var(--text-tertiary)] sm:inline">
                  {f.unit(node.unit)}
                </span>
              )}
            </>
          ) : (
            <span className="whitespace-nowrap text-caption text-[var(--text-tertiary)]">{t('rollup.noData')}</span>
          )}
        </Td>
        <Td numeric muted className="hidden md:table-cell">
          {share != null ? f.percent(share, { precision: 1 }) : '—'}
        </Td>
        <Td className="hidden sm:table-cell">
          {node.assigned > 0 ? (
            <div className="flex items-center gap-2">
              <SplitBar
                className="min-w-14 flex-1"
                height={6}
                total={node.assigned}
                segments={[{ id: 'a', value: node.approved, color: done ? 'var(--chart-s1)' : 'var(--chart-s3)' }]}
              />
              <span className="whitespace-nowrap text-caption font-semibold tabular-nums text-[var(--text-secondary)]">
                {f.number(node.approved)}/{f.number(node.assigned)}
              </span>
            </div>
          ) : (
            <span className="text-caption text-[var(--text-quaternary)]">{t('rollup.table.notAssigned')}</span>
          )}
        </Td>
      </Tr>
      {open &&
        node.children.map((c) => (
          <Rows key={c.entity.id} node={c} root={root} depth={depth + 1} expanded={expanded} onToggle={onToggle} />
        ))}
    </>
  )
}
