import { useTranslation } from 'react-i18next'
import { Search } from 'lucide-react'
import { useOrgMarket } from '../../../lib/queries'
import { EmptyState, Input, Section } from '../../../ui'
import { PreferredFactorList, RegionFactorPanel } from '../../../components/factors'
import type { CalculatorGroup } from './catalog'
import CalculatorCard from './CalculatorCard'

/** Calculators whose result depends on the grid electricity factor. */
const GRID_CALCULATORS = new Set(['scope-2-electricity'])

/**
 * Formulas attached to questionnaire line items, searchable, with the
 * emission factors they use alongside.
 */
export default function LineItemCalculators({
  all,
  groups,
  lineItems,
  query,
  onQuery,
}: {
  all: CalculatorGroup[]
  groups: CalculatorGroup[]
  lineItems: number
  query: string
  onQuery: (q: string) => void
}) {
  const { t } = useTranslation()
  const market = useOrgMarket()

  return (
    <Section
      title={t('calculators.hub.lineItemsTitle')}
      description={
        all.length > 0
          ? t('calculators.hub.lineItemsBody', { calculators: all.length, items: lineItems })
          : t('calculators.hub.lineItemsBodyNone')
      }
    >
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px] items-start">
        <div className="space-y-4 min-w-0">
          {all.length > 0 && (
            <div className="flex items-center gap-3">
              <Input
                size="sm"
                type="search"
                value={query}
                onChange={(e) => onQuery(e.target.value)}
                placeholder={t('calculators.page.searchPlaceholder')}
                aria-label={t('calculators.page.searchPlaceholder')}
                icon={<Search className="w-4 h-4" />}
                className="w-full sm:w-[320px]"
              />
              {query && (
                <span className="text-caption text-[var(--text-tertiary)] whitespace-nowrap" role="status">
                  {t('calculators.hub.shown', { count: groups.length })}
                </span>
              )}
            </div>
          )}

          {all.length === 0 ? (
            <EmptyState
              framed
              size="sm"
              art="noData"
              title={t('calculators.hub.noneTitle')}
              body={t('calculators.hub.noneBody')}
              cta={{ label: t('calculators.page.openGriTree'), to: '/reports/library' }}
            />
          ) : groups.length === 0 ? (
            <EmptyState
              variant="filtered"
              framed
              size="sm"
              title={t('calculators.page.noMatch', { query })}
              body={t('calculators.hub.noMatchBody')}
              onClearFilters={() => onQuery('')}
            />
          ) : (
            <div className="space-y-3">
              {groups.map(({ descriptor, items }) => (
                <CalculatorCard
                  key={descriptor.id}
                  descriptor={descriptor}
                  items={items}
                  gridFactor={
                    GRID_CALCULATORS.has(descriptor.id) && !market.loading ? { isCn: market.isCn } : undefined
                  }
                />
              ))}
            </div>
          )}
        </div>

        <aside className="min-w-0 xl:sticky xl:top-4">
          {market.loading ? null : market.isCn ? (
            <RegionFactorPanel linkToLibrary />
          ) : (
            <PreferredFactorList linkToLibrary />
          )}
        </aside>
      </div>
    </Section>
  )
}
