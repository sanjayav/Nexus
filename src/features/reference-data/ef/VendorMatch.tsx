import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AnimatePresence, motion } from 'framer-motion'
import { Lock, Sparkles } from 'lucide-react'
import { Banner, Button, Input, Select, StatusPill } from '../../../ui'
import { stagger } from '../../../ui/motion'
import { useFmt } from '../../../lib/fmt'
import { errorMessage, isUnconfiguredError } from '../../../lib/http/client'
import { useIntegrationStatus, integrationMissing } from '../../../lib/integrations'
import { useOrgMarket } from '../../../lib/queries'
import { FactorSourceBadge, regionLabel } from '../../../components/factors'
import { useVendorFactorMatch } from '../queries'
import type { VendorMatchRegion } from '../api'
import { categoryLabel } from './model'

const REGIONS: VendorMatchRegion[] = ['GLOBAL', 'CN', 'UK', 'US', 'EU', 'IN', 'JP', 'AU', 'CA', 'DE', 'FR']

/** Supplier name → the closest library factor, picked by the configured AI provider with its reasoning. */
export default function VendorMatch() {
  const { t } = useTranslation()
  const f = useFmt()
  const market = useOrgMarket()
  const integrations = useIntegrationStatus()
  const match = useVendorFactorMatch()
  const [vendor, setVendor] = useState('')
  const [region, setRegion] = useState<VendorMatchRegion | null>(null)
  const effectiveRegion: VendorMatchRegion = region ?? (market.isCn ? 'CN' : 'GLOBAL')

  const orgDisabled = !market.loading && !market.aiEnabled
  const unavailable = orgDisabled || isUnconfiguredError(match.error) || integrationMissing(integrations, 'ai')
  const result = match.data
  const candidates = result
    ? [
        {
          ef: result.ef,
          confidence: result.confidence,
          reasoning: result.reasoning,
          label: t('efLibrary.vendor.topMatch'),
        },
        ...result.alternates.map((a, i) => ({
          ef: a.ef,
          confidence: a.confidence,
          reasoning: a.reasoning,
          label: t('efLibrary.vendor.alt', { n: i + 1 }),
        })),
      ]
    : []

  const run = () => {
    if (!vendor.trim() || unavailable || match.isPending) return
    match.mutate({ vendor: vendor.trim(), region: effectiveRegion })
  }

  return (
    <div className="space-y-4">
      <form
        className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_180px_auto]"
        onSubmit={(e) => {
          e.preventDefault()
          run()
        }}
      >
        <Input
          value={vendor}
          onChange={(e) => setVendor(e.target.value)}
          placeholder={t('efLibrary.vendor.placeholder')}
          aria-label={t('efLibrary.vendor.vendorLabel')}
          disabled={unavailable}
        />
        <Select
          aria-label={t('efLibrary.vendor.regionLabel')}
          value={effectiveRegion}
          onChange={(e) => setRegion(e.target.value as VendorMatchRegion)}
          disabled={unavailable}
          options={REGIONS.map((r) => ({
            value: r,
            label: r === 'CN' ? t('efLibrary.vendor.china') : regionLabel(t, r),
          }))}
        />
        <Button
          type="submit"
          variant="secondary"
          loading={match.isPending}
          disabled={!vendor.trim() || unavailable}
          icon={unavailable ? <Lock className="h-4 w-4" /> : <Sparkles className="h-4 w-4" />}
          className="whitespace-nowrap"
        >
          {unavailable ? t('efLibrary.vendor.unavailable') : t('efLibrary.vendor.suggest')}
        </Button>
      </form>

      {unavailable && (
        <Banner tone="info">
          {orgDisabled ? t('efLibrary.vendor.orgDisabled') : t('efLibrary.vendor.notConfigured')}
        </Banner>
      )}
      {match.isError && !unavailable && (
        <Banner tone="danger" title={t('efLibrary.vendor.failed')}>
          {errorMessage(match.error)}
        </Banner>
      )}

      <AnimatePresence initial={false}>
        {candidates.length > 0 && (
          <motion.ul
            key={result?.ef.id}
            {...stagger.container()}
            className="divide-y divide-[var(--border-subtle)] rounded-[var(--radius-lg)] border border-[var(--border-subtle)]"
          >
            {candidates.map((c) => (
              <motion.li key={c.ef.id} {...stagger.item} className="px-4 py-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-caption text-[var(--text-tertiary)]">{c.label}</div>
                    <div className="truncate text-small font-medium text-[var(--text-primary)]">
                      {c.ef.fuel_or_activity}
                    </div>
                  </div>
                  <StatusPill
                    tone={c.confidence >= 0.8 ? 'success' : c.confidence >= 0.5 ? 'warning' : 'danger'}
                    size="sm"
                  >
                    {t('efLibrary.vendor.confidence', { value: f.percent(c.confidence, { ratio: true }) })}
                  </StatusPill>
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-2 text-caption text-[var(--text-secondary)]">
                  <span className="font-medium tabular-nums text-[var(--text-primary)]">
                    {f.exact(c.ef.co2e_per_unit, c.ef.unit)}
                  </span>
                  <FactorSourceBadge source={c.ef.source} version={c.ef.source_version} />
                  {c.ef.region && <span>{regionLabel(t, c.ef.region)}</span>}
                  {c.ef.category && <span>{categoryLabel(t, c.ef.category)}</span>}
                </div>
                <p className="mt-1.5 max-w-[72ch] text-caption text-[var(--text-secondary)]">{c.reasoning}</p>
              </motion.li>
            ))}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  )
}
