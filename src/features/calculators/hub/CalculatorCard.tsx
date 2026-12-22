import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ArrowRight } from 'lucide-react'
import type { NexusQuestionnaireItem } from '../../../lib/api/collection'
import type { CalcDescriptor } from '../../../calculators/registry'
import { localizeUnit } from '../../../calculators/labels'
import { itemLabel } from '../../../lib/itemLabel'
import { Badge } from '../../../ui'
import { PreferredFactorInline } from '../../../components/factors'

/**
 * One line-item calculator: what it computes, the inputs it asks for, and the
 * questionnaire items it fills (each opens data entry in calculator mode).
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
  const navigate = useNavigate()
  return (
    <article className="surface-paper overflow-hidden">
      <div className="p-5">
        <div className="flex items-start justify-between gap-3">
          <h3 className="type-h3 text-[var(--text-primary)] min-w-0">{descriptor.title}</h3>
          <Badge variant="gray" size="sm">
            {t('calculators.page.lineItemCount', { count: items.length })}
          </Badge>
        </div>
        <p className="text-small text-[var(--text-secondary)] mt-1 max-w-[65ch]">{descriptor.description}</p>
        <ul className="mt-3 flex items-center gap-1.5 flex-wrap" aria-label={t('calculators.hub.inputs')}>
          {descriptor.inputs.map((inp) => (
            <li key={inp.key} className="chip">
              {inp.label}
              {inp.unit && <span className="text-[var(--text-tertiary)]">{localizeUnit(t, inp.unit)}</span>}
            </li>
          ))}
        </ul>
        {gridFactor && (
          <div className="mt-3 pt-3 border-t border-[var(--border-subtle)]">
            <PreferredFactorInline isCn={gridFactor.isCn} />
          </div>
        )}
      </div>

      <ul className="border-t border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)]">
        {items.map((it) => (
          <li key={it.id}>
            <button
              type="button"
              onClick={() => navigate(`/data/entry/${it.id}?mode=Calculator`)}
              className="w-full text-left px-5 min-h-[48px] py-2.5 flex items-center gap-3 hover:bg-[var(--bg-hover)] focus-visible:bg-[var(--bg-hover)] transition-colors duration-micro group"
            >
              <span className="text-caption tabular-nums text-[var(--text-tertiary)] whitespace-nowrap w-[6.5rem] flex-shrink-0 hidden sm:block">
                {it.gri_code}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-small font-medium text-[var(--text-primary)] truncate">
                  {itemLabel(it, i18n.language)}
                </span>
                <span className="block text-caption text-[var(--text-tertiary)] truncate">
                  <span className="sm:hidden">{it.gri_code} · </span>
                  {[
                    it.section,
                    it.unit ? localizeUnit(t, it.unit) : null,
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
        <footer className="px-5 py-3 bg-[var(--bg-subtle)] text-caption text-[var(--text-tertiary)] border-t border-[var(--border-subtle)]">
          {t('calculators.page.methodology', { notes: descriptor.footnotes.join(t('calculators.page.listSeparator')) })}
        </footer>
      )}
    </article>
  )
}
