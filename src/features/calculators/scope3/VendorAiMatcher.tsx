import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AnimatePresence, motion } from 'framer-motion'
import { ChevronDown, Lock, Sparkles } from 'lucide-react'
import type { Scope3Calculator } from '../../../calculators/scope3'
import { scope3OptionLabel } from '../../../calculators/labels'
import type { AiEfMatchRequest, AiEfRow } from '../../../lib/api/ai'
import { errorMessage, isUnconfiguredError } from '../../../lib/http/client'
import { integrationMissing, useIntegrationStatus } from '../../../lib/integrations'
import { useOrgMarket } from '../../../lib/queries'
import { Button, notify } from '../../../ui'
import { collapseMotion } from '../../../ui/motion'
import { CalcField, CalcInput, CalcSelect, Callout } from '../../../components/factors'
import { useAcceptEfMatch, useEfMatch } from '../queries'
import EfMatchCard from './EfMatchCard'

type AiRegion = NonNullable<AiEfMatchRequest['region']>
const AI_REGIONS: AiRegion[] = ['GLOBAL', 'CN', 'UK', 'US', 'EU', 'IN', 'JP', 'AU', 'CA', 'DE', 'FR']

/** Spend-based GHG Protocol category hint for the model (free text on the server). */
const CATEGORY_HINT: Partial<Record<number, string>> = {
  1: 'Cat 1 - Purchased goods',
  2: 'Cat 2 - Capital goods',
  4: 'Cat 4 - Transportation',
  6: 'Cat 6 - Business travel',
  7: 'Cat 7 - Employee commute',
}

/**
 * Vendor → emission-factor matcher for spend-based methods. The model picks
 * the closest factor from the org's library; "Use this factor" records it on
 * the calculation (`ef_override*`) so reviewers see which factor was chosen.
 */
export default function VendorAiMatcher({
  calculator,
  values,
  onChange,
}: {
  calculator: Scope3Calculator
  values: Record<string, string>
  onChange: (v: Record<string, string>) => void
}) {
  const { t } = useTranslation()
  const market = useOrgMarket()
  const integrations = useIntegrationStatus()
  const matcher = useEfMatch()
  const accept = useAcceptEfMatch()
  const [vendor, setVendor] = useState(values.vendor_name || '')
  const [regionPick, setRegionPick] = useState<AiRegion | null>(null)
  const [vendorErr, setVendorErr] = useState<string | null>(null)
  const [altsOpen, setAltsOpen] = useState(false)
  const [appliedEfId, setAppliedEfId] = useState<string | null>(null)

  const region: AiRegion = regionPick ?? (market.isCn ? 'CN' : 'GLOBAL')
  const orgDisabled = !market.loading && !market.aiEnabled
  const unconfigured =
    (matcher.error != null && isUnconfiguredError(matcher.error)) || integrationMissing(integrations, 'ai')
  const unavailable = unconfigured || orgDisabled
  const match = matcher.data?.match ?? null

  const run = () => {
    if (!vendor.trim()) {
      setVendorErr(t('scope3.page.enterVendor'))
      return
    }
    setAppliedEfId(null)
    const spend = Number(values.spend || '')
    const spendCategory = values.sector || values.material || values.travel_class || ''
    matcher.mutate({
      vendorName: vendor.trim(),
      spendCategory: spendCategory || undefined,
      region,
      spendAmount: Number.isFinite(spend) && spend > 0 ? spend : undefined,
      spendCurrency: 'USD',
      scope: 3,
      category: CATEGORY_HINT[calculator.category],
    })
  }

  const applyEf = (ef: AiEfRow, matchId: string | null) => {
    onChange({
      ...values,
      vendor_name: vendor,
      ef_override: String(ef.co2e_per_unit),
      ef_override_id: ef.id,
      ef_override_source: ef.source,
      ef_override_unit: ef.unit,
    })
    setAppliedEfId(ef.id)
    notify.success(t('scope3.page.efApplied', { name: ef.fuel_or_activity }))
    // Audit only: the choice is already applied, so a failed record is not an error for the user.
    if (matchId) accept.mutate(matchId)
  }

  return (
    <section
      className="rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-4"
      aria-labelledby="ai-matcher"
    >
      <div className="flex items-center gap-2">
        <Sparkles className="w-4 h-4 text-[var(--color-brand)]" aria-hidden />
        <h3 id="ai-matcher" className="type-h3 text-[var(--text-primary)]">
          {t('scope3.page.aiMatcherTitle')}
        </h3>
      </div>
      <p className="text-caption text-[var(--text-tertiary)] mt-0.5">{t('scope3.page.aiMatcherBody')}</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-[minmax(0,1fr)_160px_auto] sm:items-end">
        <CalcField label={t('scope3.page.vendorName')} error={vendorErr}>
          {(p) => (
            <CalcInput
              {...p}
              type="text"
              value={vendor}
              onChange={(e) => {
                setVendor(e.target.value)
                setVendorErr(null)
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !unavailable) run()
              }}
              placeholder={t('scope3.page.vendorPlaceholder')}
            />
          )}
        </CalcField>
        <CalcField label={t('scope3.page.region')}>
          {(p) => (
            <CalcSelect {...p} value={region} onChange={(e) => setRegionPick(e.target.value as AiRegion)}>
              {AI_REGIONS.map((r) => (
                <option key={r} value={r}>
                  {scope3OptionLabel(t, r)}
                </option>
              ))}
            </CalcSelect>
          )}
        </CalcField>
        <Button
          variant="secondary"
          size="lg"
          onClick={run}
          loading={matcher.isPending}
          disabled={unavailable || integrations.loading}
          aria-label={unavailable ? t('scope3.page.aiUnavailable') : t('scope3.page.suggestAria')}
          icon={unavailable ? <Lock className="w-4 h-4" /> : <Sparkles className="w-4 h-4" />}
          className="whitespace-nowrap"
        >
          {unavailable ? t('scope3.page.aiUnavailable') : t('scope3.page.suggestEf')}
        </Button>
      </div>

      {matcher.error != null && !unavailable && (
        <div className="mt-3">
          <Callout tone="danger">{errorMessage(matcher.error)}</Callout>
        </div>
      )}
      {unavailable && (
        <div className="mt-3">
          <Callout tone="info">
            {orgDisabled ? t('scope3.page.aiOrgDisabled') : t('scope3.page.aiNotConfigured')}
          </Callout>
        </div>
      )}

      {match && (
        <div className="mt-3 space-y-2">
          <EfMatchCard
            ef={match.ef}
            confidence={match.confidence}
            reasoning={match.reasoning}
            badge={t('scope3.page.topMatch')}
            applied={appliedEfId === match.ef.id}
            onUse={() => applyEf(match.ef, match.id)}
          />
          {match.alternates.length > 0 && (
            <div>
              <button
                type="button"
                onClick={() => setAltsOpen((o) => !o)}
                aria-expanded={altsOpen}
                className="inline-flex items-center gap-1 min-h-[32px] text-caption font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform duration-micro ${altsOpen ? '' : '-rotate-90'}`}
                  aria-hidden
                />
                {t('scope3.page.alternates', { count: match.alternates.length })}
              </button>
              <AnimatePresence initial={false}>
                {altsOpen && (
                  <motion.div {...collapseMotion} className="overflow-hidden">
                    <div className="pt-2 space-y-2">
                      {match.alternates.map((alt, i) => (
                        <EfMatchCard
                          key={alt.ef.id}
                          ef={alt.ef}
                          confidence={alt.confidence}
                          reasoning={alt.reasoning}
                          badge={t('scope3.page.altN', { n: i + 1 })}
                          applied={appliedEfId === alt.ef.id}
                          onUse={() => applyEf(alt.ef, match.id)}
                        />
                      ))}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}
          {match.overallNotes && <p className="text-caption text-[var(--text-tertiary)] mt-1">{match.overallNotes}</p>}
        </div>
      )}
    </section>
  )
}
