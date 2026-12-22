import { useTranslation } from 'react-i18next'
import { ArrowLeft, ChevronRight, ExternalLink } from 'lucide-react'
import type { PcafAssetCalculator } from '../../../calculators/pcaf'
import { PCAF_CALCULATORS } from '../../../calculators/pcaf/registry'
import { SideSheet, Tooltip } from '../../../ui'
import AssetCalculator from './AssetCalculator'

const PCAF_STANDARD_URL = 'https://carbonaccountingfinancials.com/standard'

/** Add an asset: pick the PCAF asset class, then fill its calculator. */
export default function AddAssetSheet({
  open,
  onClose,
  picked,
  onPick,
  reportingYear,
  onSaved,
}: {
  open: boolean
  onClose: () => void
  picked: PcafAssetCalculator | null
  onPick: (c: PcafAssetCalculator | null) => void
  reportingYear: number
  onSaved: () => void
}) {
  const { t } = useTranslation()
  const name = (c: PcafAssetCalculator) => t(`pcaf.assetClasses.${c.assetClass}.name`, { defaultValue: c.name })

  const title = picked ? (
    <span className="flex items-center gap-1.5 min-w-0">
      <Tooltip content={t('pcaf.drawer.pickDifferent')}>
        <button
          type="button"
          onClick={() => onPick(null)}
          aria-label={t('pcaf.drawer.pickDifferent')}
          className="w-8 h-8 -ml-1.5 inline-flex flex-shrink-0 items-center justify-center rounded-[var(--radius-md)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden />
        </button>
      </Tooltip>
      <span className="truncate">{name(picked)}</span>
    </span>
  ) : (
    t('pcaf.drawer.title')
  )

  return (
    <SideSheet
      open={open}
      onClose={onClose}
      title={title}
      description={picked ? undefined : t('pcaf.drawer.intro')}
      width={640}
    >
      {picked ? (
        <AssetCalculator key={picked.id} calculator={picked} reportingYear={reportingYear} onSaved={onSaved} />
      ) : (
        <>
          <ul className="rounded-[var(--radius-xl)] border border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)] overflow-hidden">
            {PCAF_CALCULATORS.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() => onPick(c)}
                  className="w-full text-left px-4 py-3 min-h-[56px] flex items-center gap-3 hover:bg-[var(--bg-hover)] transition-colors duration-micro group"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-small font-medium text-[var(--text-primary)]">{name(c)}</span>
                    <span className="block text-caption text-[var(--text-tertiary)] mt-0.5">
                      {t(`pcaf.assetClasses.${c.assetClass}.description`, { defaultValue: c.description })}
                    </span>
                  </span>
                  <ChevronRight
                    className="w-4 h-4 text-[var(--text-tertiary)] group-hover:text-[var(--text-primary)] flex-shrink-0"
                    aria-hidden
                  />
                </button>
              </li>
            ))}
          </ul>
          <a
            href={PCAF_STANDARD_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-4 inline-flex items-center gap-1 text-caption text-[var(--text-tertiary)] hover:text-[var(--color-brand)]"
          >
            {t('pcaf.calculator.methodology')} <ExternalLink className="w-3 h-3" aria-hidden />
          </a>
        </>
      )}
    </SideSheet>
  )
}
