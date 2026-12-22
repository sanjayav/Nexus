import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2, Search, Trash2 } from 'lucide-react'
import { errorMessage } from '../../../lib/http/client'
import {
  EmptyState,
  Input,
  Section,
  Select,
  StatusPill,
  Table,
  TableFrame,
  TableToolbar,
  Td,
  Th,
  Tooltip,
  Tr,
  notify,
  useConfirm,
} from '../../../ui'
import type { PcafAsset, PcafAssetClass } from '../api'
import { useDeletePcafAsset } from '../queries'
import { ASSET_CLASSES, dqTone, num, useAssetClassLabel, usePcafFormat } from './format'

type SortKey = 'financed' | 'outstanding' | 'dq'

/**
 * The portfolio, one row per holding: search by counterparty, filter by
 * asset class, sort by the figures. Delete is confirmed.
 */
export default function PortfolioGrid({ assets, onAdd }: { assets: PcafAsset[]; onAdd: () => void }) {
  const { t } = useTranslation()
  const classLabel = useAssetClassLabel()
  const { f, money, tonnes } = usePcafFormat()
  const confirm = useConfirm()
  const remove = useDeletePcafAsset()
  const [filterClass, setFilterClass] = useState<PcafAssetClass | ''>('')
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<{ key: SortKey; dir: 'asc' | 'desc' }>({ key: 'financed', dir: 'desc' })

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    const value = (a: PcafAsset) =>
      sort.key === 'financed'
        ? num(a.financed_emissions_total)
        : sort.key === 'outstanding'
          ? num(a.outstanding_amount)
          : a.data_quality_score
    return assets
      .filter(
        (a) => (!filterClass || a.asset_class === filterClass) && (!q || a.counterparty_name.toLowerCase().includes(q)),
      )
      .sort((a, b) => (sort.dir === 'asc' ? value(a) - value(b) : value(b) - value(a)))
  }, [assets, filterClass, query, sort])

  const sortOn = (key: SortKey) => () =>
    setSort((s) => ({ key, dir: s.key === key && s.dir === 'desc' ? 'asc' : 'desc' }))
  const dirOf = (key: SortKey) => (sort.key === key ? sort.dir : 'none')

  const onDelete = async (a: PcafAsset) => {
    const ok = await confirm({
      title: t('pcaf.grid.deleteTitle', { name: a.counterparty_name }),
      description: t('pcaf.grid.deleteBody'),
      confirmLabel: t('pcaf.grid.delete'),
      tone: 'destructive',
    })
    if (!ok) return
    remove.mutate(a.id, {
      onSuccess: () => notify.success(t('pcaf.grid.deleted', { name: a.counterparty_name })),
      onError: (e) => notify.error(t('pcaf.grid.deleteFailed'), { description: errorMessage(e) }),
    })
  }

  const filtering = Boolean(query.trim() || filterClass)

  return (
    <Section
      title={t('pcaf.grid.title')}
      description={t('pcaf.grid.countSummary', { shown: rows.length, count: assets.length })}
    >
      <TableFrame
        toolbar={
          <TableToolbar
            search={
              <Input
                size="sm"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t('pcaf.grid.searchPlaceholder')}
                aria-label={t('pcaf.grid.searchPlaceholder')}
                icon={<Search className="w-4 h-4" />}
                className="w-full sm:w-[280px]"
              />
            }
            filters={
              <Select
                size="sm"
                value={filterClass}
                onChange={(e) => setFilterClass(e.target.value as PcafAssetClass | '')}
                aria-label={t('pcaf.grid.allAssetClasses')}
                options={[
                  { value: '', label: t('pcaf.grid.allAssetClasses') },
                  ...ASSET_CLASSES.map((k) => ({ value: k, label: classLabel(k) })),
                ]}
                className="w-full sm:w-[220px]"
              />
            }
          />
        }
      >
        {rows.length === 0 ? (
          filtering ? (
            <EmptyState
              variant="filtered"
              density="compact"
              onClearFilters={() => {
                setQuery('')
                setFilterClass('')
              }}
            />
          ) : (
            <EmptyState
              density="compact"
              art="noData"
              title={t('pcaf.grid.emptyTitle')}
              body={t('pcaf.grid.emptyBody')}
              cta={{ label: t('pcaf.grid.emptyAction'), onClick: onAdd }}
            />
          )
        ) : (
          <Table className="min-w-[760px]">
            <thead>
              <tr>
                <Th>{t('pcaf.grid.counterparty')}</Th>
                <Th>{t('pcaf.grid.assetClass')}</Th>
                <Th numeric sort={dirOf('outstanding')} onSort={sortOn('outstanding')}>
                  {t('pcaf.grid.outstanding')}
                </Th>
                <Th numeric>{t('pcaf.grid.attribution')}</Th>
                <Th numeric sort={dirOf('financed')} onSort={sortOn('financed')}>
                  {t('pcaf.grid.financed')}
                </Th>
                <Th numeric sort={dirOf('dq')} onSort={sortOn('dq')}>
                  {t('pcaf.grid.dq')}
                </Th>
                <Th className="w-12">
                  <span className="sr-only">{t('pcaf.grid.actions')}</span>
                </Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((a) => {
                const busy = remove.isPending && remove.variables === a.id
                return (
                  <Tr key={a.id} className="group">
                    <Td>
                      <div className="font-medium text-[var(--text-primary)]">{a.counterparty_name}</div>
                      {a.counterparty_sector && (
                        <div className="text-caption text-[var(--text-tertiary)]">
                          {t(`pcaf.options.counterpartySector.${a.counterparty_sector}`, {
                            defaultValue: a.counterparty_sector,
                          })}
                          {a.counterparty_country ? ` · ${a.counterparty_country}` : ''}
                        </div>
                      )}
                    </Td>
                    <Td>{classLabel(a.asset_class)}</Td>
                    <Td numeric>{money(a.outstanding_amount, { compact: false })}</Td>
                    <Td numeric muted>
                      {f.number(num(a.attribution_factor), { precision: 4 })}
                    </Td>
                    <Td numeric className="font-medium !text-[var(--text-primary)]">
                      {tonnes(a.financed_emissions_total)}
                    </Td>
                    <Td numeric>
                      <StatusPill tone={dqTone(a.data_quality_score)} size="sm" title={t('pcaf.grid.dqTitle')}>
                        {a.data_quality_score}
                      </StatusPill>
                    </Td>
                    <Td className="text-right">
                      <Tooltip content={t('pcaf.grid.delete')}>
                        <button
                          type="button"
                          onClick={() => void onDelete(a)}
                          disabled={busy}
                          aria-label={t('pcaf.grid.deleteAria', { name: a.counterparty_name })}
                          className="w-8 h-8 inline-flex items-center justify-center rounded-[var(--radius-md)] text-[var(--text-tertiary)] hover:text-[var(--status-danger)] hover:bg-[var(--status-danger-soft)] lg:opacity-0 lg:group-hover:opacity-100 focus-visible:opacity-100 transition-[opacity,color,background-color] duration-micro disabled:opacity-100"
                        >
                          {busy ? (
                            <Loader2 className="w-4 h-4 animate-spin" aria-hidden />
                          ) : (
                            <Trash2 className="w-4 h-4" aria-hidden />
                          )}
                        </button>
                      </Tooltip>
                    </Td>
                  </Tr>
                )
              })}
            </tbody>
          </Table>
        )}
      </TableFrame>
    </Section>
  )
}
