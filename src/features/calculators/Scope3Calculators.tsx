import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router-dom'
import { SCOPE3_CALCULATORS } from '../../calculators/scope3'
import JargonTooltip from '../../components/JargonTooltip'
import { PageHeader } from '../../ui'
import CategoryRail from './scope3/CategoryRail'
import CalculatorPanel from './scope3/CalculatorPanel'

/**
 * /calculators/scope3 — the 15 GHG Protocol Scope 3 categories. Pick a
 * category (kept in `?category=` so a calculation can be linked; category 1
 * when none is given), choose the best method there is data for, enter the
 * inputs and get tCO₂e with the emission factor behind it.
 */
export default function Scope3CalculatorsPage() {
  const { t } = useTranslation()
  const [params, setParams] = useSearchParams()
  const selectedId = params.get('category')
  // Category 1 opens by default: the page always leads with a calculator.
  const selected = SCOPE3_CALCULATORS.find((c) => c.id === selectedId) ?? SCOPE3_CALCULATORS[0]

  const select = (id: string) => {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        next.set('category', id)
        return next
      },
      { replace: true },
    )
  }

  return (
    <>
      <PageHeader
        breadcrumbs={[
          { label: t('scope3.page.breadcrumbCalculators'), to: '/calculators' },
          { label: t('scope3.page.title') },
        ]}
        eyebrow={t('scope3.page.eyebrow')}
        title={t('scope3.page.title')}
        description={
          <>
            {t('scope3.page.lead')} <JargonTooltip term="GHG" iconOnly />
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[220px_minmax(0,1fr)] items-start">
        <CategoryRail selectedId={selected.id} onSelect={select} />
        <div className="min-w-0">
          <CalculatorPanel key={selected.id} calculator={selected} />
        </div>
      </div>
    </>
  )
}
