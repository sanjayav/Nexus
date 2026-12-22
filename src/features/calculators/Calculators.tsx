import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { BookOpen } from 'lucide-react'
import SetupGuard from '../../components/SetupGuard'
import { Button, PageHeader, SkeletonCard, StateBoundary } from '../../ui'
import { useQuestionnaireTree } from './queries'
import { useCalculatorCatalog } from './hub/catalog'
import ToolCards from './hub/ToolCards'
import LineItemCalculators from './hub/LineItemCalculators'
import CoverageGap from './hub/CoverageGap'

/**
 * /calculators — the calculator hub. Leads with the two standalone
 * calculators (Scope 3 value chain, PCAF financed emissions), then the
 * formulas attached to questionnaire line items, then the Calculator-mode
 * items that still have no formula. China-market orgs see the MEE grid
 * factors next to the line-item calculators.
 */
export default function Calculators() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const tree = useQuestionnaireTree()
  const [query, setQuery] = useState('')
  const { all, groups, uncovered, lineItems } = useCalculatorCatalog(tree.data, query)

  if (tree.isSuccess && tree.data.length === 0) return <SetupGuard onReady={() => void tree.refetch()} />

  return (
    <>
      <PageHeader
        title={t('calculators.page.title')}
        description={t('calculators.page.lead')}
        actions={
          <Button
            variant="secondary"
            icon={<BookOpen className="w-4 h-4" />}
            onClick={() => navigate('/data/ef-library')}
          >
            {t('calculators.page.efLibrary')}
          </Button>
        }
      />

      <div className="space-y-10">
        <ToolCards />

        <StateBoundary
          loading={tree.isPending}
          error={tree.error}
          hasData={tree.data !== undefined}
          onRetry={() => void tree.refetch()}
          errorState={{ title: t('calculators.page.errorTitle') }}
          skeleton={
            <div className="space-y-3">
              {[0, 1].map((i) => (
                <SkeletonCard key={i} />
              ))}
            </div>
          }
        >
          {() => (
            <div className="space-y-10">
              <LineItemCalculators all={all} groups={groups} lineItems={lineItems} query={query} onQuery={setQuery} />
              {uncovered.length > 0 && !query && <CoverageGap items={uncovered} />}
            </div>
          )}
        </StateBoundary>
      </div>
    </>
  )
}
