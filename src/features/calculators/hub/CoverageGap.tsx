import { useTranslation } from 'react-i18next'
import type { NexusQuestionnaireItem } from '../../../lib/api/collection'
import { itemLabel } from '../../../lib/itemLabel'
import { Section } from '../../../ui'

const SHOWN = 10

/** Calculator-mode line items with no registered formula: entered by hand. */
export default function CoverageGap({ items }: { items: NexusQuestionnaireItem[] }) {
  const { t, i18n } = useTranslation()
  return (
    <Section title={t('calculators.hub.gapTitle', { count: items.length })} description={t('calculators.hub.gapBody')}>
      <ul className="grid gap-x-6 sm:grid-cols-2 border-t border-[var(--border-subtle)]">
        {items.slice(0, SHOWN).map((it) => (
          <li key={it.id} className="flex items-baseline gap-3 py-2.5 border-b border-[var(--border-subtle)] min-w-0">
            <span className="text-caption tabular-nums text-[var(--text-tertiary)] whitespace-nowrap">
              {it.gri_code}
            </span>
            <span className="text-small text-[var(--text-secondary)] truncate">{itemLabel(it, i18n.language)}</span>
          </li>
        ))}
      </ul>
      {items.length > SHOWN && (
        <p className="mt-2.5 text-caption text-[var(--text-tertiary)]">
          {t('calculators.page.andMore', { count: items.length - SHOWN })}
        </p>
      )}
    </Section>
  )
}
