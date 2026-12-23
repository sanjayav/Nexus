import { useState } from 'react'
import { Search } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import {
  EmptyState,
  Input,
  SegmentedControl,
  Select,
  StatusPill,
  Table,
  TableFrame,
  TableToolbar,
  Td,
  Th,
  Tr,
} from '../../../ui'
import { useFmt, type Fmt } from '../../../lib/fmt'
import type { IxFact, IxPeriod } from './ixbrlFacts'
import { useUnitLabel } from '../ixbrl/useUnitLabel'

export interface FactMeta {
  label?: string
  framework?: string
  griCode?: string
}

function periodText(p: IxPeriod, f: Fmt, t: (k: string, o?: Record<string, unknown>) => string): string {
  if (p.kind === 'instant' && p.instant) return t('ixbrl.facts.asAt', { date: f.tableDate(p.instant) })
  if (p.kind === 'duration') return t('ixbrl.facts.range', { from: f.tableDate(p.start), to: f.tableDate(p.end) })
  return '—'
}

function valueText(fact: IxFact, f: Fmt): string {
  if (fact.nil) return '—'
  // Exact tagged value — never rounded for display.
  if (fact.kind === 'numeric' && fact.value != null) return f.exact(fact.value)
  return fact.raw
}

type StatusFilter = 'all' | 'tagged' | 'nil'

/**
 * Tagged facts — a dense, sticky-header table for checking a filing: search
 * by concept, filter by tag state and framework. Exact values, never compacted.
 */
export default function FactTable({ facts, meta }: { facts: IxFact[]; meta: Map<string, FactMeta> }) {
  const { t } = useTranslation()
  const f = useFmt()
  const unitLabel = useUnitLabel()
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState<StatusFilter>('all')
  const [framework, setFramework] = useState('all')

  const rows = facts.map((fact) => {
    const m = meta.get(fact.name) ?? {}
    return {
      fact,
      framework: m.framework ?? null,
      label: m.label ?? fact.name.split(':').pop() ?? fact.name,
      source: [
        m.framework ? t(`ixbrl.frameworks.${m.framework}`, { defaultValue: m.framework.toUpperCase() }) : null,
        m.griCode ? `GRI ${m.griCode}` : null,
      ]
        .filter(Boolean)
        .join(t('ixbrl.sep')),
      value: valueText(fact, f),
      unit: unitLabel(fact.measure),
      period: periodText(fact.period, f, t),
    }
  })

  const frameworks = Array.from(new Set(rows.map((r) => r.framework).filter((x): x is string => Boolean(x)))).sort()
  const nilCount = rows.filter((r) => r.fact.nil).length
  const q = query.trim().toLowerCase()
  const shown = rows.filter(
    (r) =>
      (status === 'all' || (status === 'nil') === r.fact.nil) &&
      (framework === 'all' || r.framework === framework) &&
      (!q || r.label.toLowerCase().includes(q) || r.fact.name.toLowerCase().includes(q)),
  )
  const clear = () => {
    setQuery('')
    setStatus('all')
    setFramework('all')
  }

  return (
    <TableFrame
      maxHeight={560}
      toolbar={
        <TableToolbar
          search={
            <Input
              size="sm"
              icon={<Search className="h-3.5 w-3.5" />}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('ixbrl.facts.search')}
              aria-label={t('ixbrl.facts.search')}
            />
          }
          filters={
            <>
              <SegmentedControl
                size="sm"
                aria-label={t('ixbrl.facts.status')}
                value={status}
                onChange={setStatus}
                options={[
                  { value: 'all', label: t('ixbrl.facts.filterAll', { count: rows.length }) },
                  { value: 'tagged', label: t('ixbrl.facts.filterTagged', { count: rows.length - nilCount }) },
                  { value: 'nil', label: t('ixbrl.facts.filterNil', { count: nilCount }) },
                ]}
              />
              {frameworks.length > 1 && (
                <Select
                  size="sm"
                  aria-label={t('ixbrl.facts.source')}
                  value={framework}
                  onChange={(e) => setFramework(e.target.value)}
                  options={[
                    { value: 'all', label: t('ixbrl.facts.allFrameworks') },
                    ...frameworks.map((fw) => ({
                      value: fw,
                      label: t(`ixbrl.frameworks.${fw}`, { defaultValue: fw.toUpperCase() }),
                    })),
                  ]}
                />
              )}
            </>
          }
        />
      }
      footer={
        <span className="tabular-nums">
          {t('ixbrl.facts.showing', { shown: f.number(shown.length), total: f.number(rows.length) })}
        </span>
      }
    >
      {shown.length === 0 ? (
        <EmptyState variant="filtered" density="compact" onClearFilters={clear} />
      ) : (
        <Table className="min-w-[860px]">
          <caption className="sr-only">{t('ixbrl.tabs.facts')}</caption>
          <thead>
            <tr>
              <Th sticky>{t('ixbrl.facts.concept')}</Th>
              <Th sticky numeric>
                {t('ixbrl.facts.value')}
              </Th>
              <Th sticky>{t('ixbrl.facts.unit')}</Th>
              <Th sticky>{t('ixbrl.facts.period')}</Th>
              <Th sticky>{t('ixbrl.facts.source')}</Th>
              <Th sticky>{t('ixbrl.facts.status')}</Th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <Tr key={r.fact.id}>
                <Td className="max-w-[420px]">
                  <span className="block truncate font-medium text-[var(--text-primary)]">{r.label}</span>
                  <span className="block truncate font-mono text-caption text-[var(--text-tertiary)]">
                    {r.fact.name}
                  </span>
                </Td>
                <Td
                  numeric
                  className={r.fact.nil ? '!text-[var(--text-quaternary)]' : 'font-medium !text-[var(--text-primary)]'}
                >
                  {r.value}
                </Td>
                <Td muted className="whitespace-nowrap">
                  {r.unit || '—'}
                </Td>
                <Td muted className="whitespace-nowrap tabular-nums">
                  {r.period}
                </Td>
                <Td muted className="whitespace-nowrap text-caption">
                  {r.source || '—'}
                </Td>
                <Td>
                  {r.fact.nil ? (
                    <StatusPill tone="warning" size="sm" dot>
                      {t('ixbrl.facts.nil')}
                    </StatusPill>
                  ) : (
                    <StatusPill tone="success" size="sm">
                      {t('ixbrl.facts.tagged')}
                    </StatusPill>
                  )}
                </Td>
              </Tr>
            ))}
          </tbody>
        </Table>
      )}
    </TableFrame>
  )
}
