import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ArrowRight } from 'lucide-react'
import type { NexusQuestionnaireItem } from '../../../lib/api/collection'
import type { CalcDescriptor } from '../../../calculators/registry'
import { localizeUnit } from '../../../calculators/labels'
import { itemLabel } from '../../../lib/itemLabel'
import { useFmt } from '../../../lib/fmt'
import { PreferredFactorInline } from '../../../components/factors'
import { itemSectionLabel } from '../../../components/value-entry/labels'

/**
 * One line-item calculator: what it computes, the inputs it asks for, and the
 * questionnaire items it fills (each opens data entry in calculator mode).
 * Not a card: a block on the page under one hairline, its line items as rows.
 */
export default function CalculatorCard({
  descriptor,
  items,
  gridFactor,
}: {
  descriptor: CalcDescriptor
  items: NexusQuestionnaireItem[]
  /** Show the preferred grid factor this calculator uses (`isCn` picks the market). */
  gridFactor?: { isCn: boolean }
}) {
  const { t, i18n } = useTranslation()
  const f = useFmt()
  const navigate = useNavigate()
  return (
    <article className="border-t border-[var(--border-default)] pt-5">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="type-h3 min-w-0 text-[var(--text-primary)]">{descriptor.title}</h3>
        <span className="flex-shrink-0 whitespace-nowrap text-caption tabular-nums text-[var(--text-tertiary)]">
          {t('calculators.page.lineItemCount', { count: items.length })}
        </span>
      </div>
      <p className="mt-1 max-w-[65ch] text-small text-[var(--text-secondary)]">{descriptor.description}</p>
      <div className="mt-2 flex flex-wrap items-baseline gap-x-2 text-caption text-[var(--text-tertiary)]">
        <span id={`calc-inputs-${descriptor.id}`}>{t('calculators.hub.inputs')}</span>
        <ul className="flex flex-wrap items-baseline gap-x-2" aria-labelledby={`calc-inputs-${descriptor.id}`}>
          {descriptor.inputs.map((inp, i) => (
            <li key={inp.key} className="whitespace-nowrap text-[var(--text-secondary)]">
              {i > 0 && (
                <span aria-hidden className="mr-2 text-[var(--text-quaternary)]">
                  ·
                </span>
              )}
              {inp.label}
              {inp.unit && (
                <span className="ml-1 text-[var(--text-tertiary)]">{f.unit(localizeUnit(t, inp.unit))}</span>
              )}
            </li>
          ))}
        </ul>
      </div>
      {gridFactor && (
        <div className="mt-2">
          <PreferredFactorInline isCn={gridFactor.isCn} />
        </div>
      )}

      <ul className="mt-3 divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)]">
        {items.map((it) => (
          <li key={it.id}>
            <button
              type="button"
              onClick={() => navigate(`/data/entry/${it.id}?mode=Calculator`)}
              className="w-full text-left min-h-[var(--row-h)] py-1.5 flex items-center gap-3 hover:bg-[var(--bg-hover)] focus-visible:bg-[var(--bg-hover)] transition-colors duration-micro group"
            >
              <span className="w-[6.5rem] flex-shrink-0 whitespace-nowrap font-mono text-caption text-[var(--text-tertiary)]">
                {it.gri_code}
              </span>
              <span className="flex min-w-0 flex-1 items-baseline gap-2.5 text-small">
                <span className="truncate font-medium text-[var(--text-primary)]">{itemLabel(it, i18n.language)}</span>
                <span className="hidden min-w-0 flex-1 truncate text-[var(--text-tertiary)] lg:inline">
                  {[
                    itemSectionLabel(t, it),
                    it.unit ? f.unit(localizeUnit(t, it.unit)) : null,
                    it.reporting_scope === 'jv' ? t('calculators.hub.jv') : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </span>
              <span className="text-caption font-medium text-[var(--text-tertiary)] group-hover:text-[var(--text-primary)] whitespace-nowrap hidden md:inline">
                {t('calculators.hub.open')}
              </span>
              <ArrowRight
                className="w-4 h-4 text-[var(--text-tertiary)] group-hover:text-[var(--text-primary)] group-hover:translate-x-0.5 transition-transform duration-micro flex-shrink-0"
                aria-hidden
              />
            </button>
          </li>
        ))}
      </ul>

      {descriptor.footnotes && descriptor.footnotes.length > 0 && (
        <footer className="break-words border-t border-[var(--border-subtle)] pt-2 text-caption text-[var(--text-tertiary)]">
          {t('calculators.page.methodology', { notes: descriptor.footnotes.join(t('calculators.page.listSeparator')) })}
        </footer>
      )}
    </article>
  )
}
