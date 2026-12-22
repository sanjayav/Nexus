import { useTranslation } from 'react-i18next'
import { SCOPE3_CALCULATORS } from '../../../calculators/scope3'
import { localizeScope3 } from '../../../calculators/labels'
import { Select } from '../../../ui'
import { bareName } from './form'

/** Upstream (1–8) and downstream (9–15) halves of the value chain. */
const GROUPS = [
  { id: 'upstream', from: 1, to: 8 },
  { id: 'downstream', from: 9, to: 15 },
] as const

/**
 * The 15 GHG Protocol categories: a rail on desktop (grouped upstream /
 * downstream), one select below `lg`.
 */
export default function CategoryRail({ selectedId, onSelect }: { selectedId: string; onSelect: (id: string) => void }) {
  const { t } = useTranslation()
  const name = (id: string) => {
    const c = SCOPE3_CALCULATORS.find((x) => x.id === id)
    return c ? bareName(localizeScope3(t, c).shortName) : id
  }

  return (
    <>
      <div className="lg:hidden">
        <Select
          label={t('scope3.page.categoriesHeading')}
          value={selectedId}
          onChange={(e) => onSelect(e.target.value)}
          options={SCOPE3_CALCULATORS.map((c) => ({
            value: c.id,
            label: `${t('scope3.page.catLabel', { n: c.category })} · ${name(c.id)}`,
          }))}
        />
      </div>

      <nav aria-label={t('scope3.page.categoriesHeading')} className="hidden lg:block lg:sticky lg:top-4 space-y-5">
        {GROUPS.map((g) => (
          <div key={g.id}>
            <h2 className="px-2.5 pb-1.5 text-caption font-medium text-[var(--text-tertiary)]">
              {t(`scope3.rail.${g.id}`)}
            </h2>
            <ul className="space-y-px">
              {SCOPE3_CALCULATORS.filter((c) => c.category >= g.from && c.category <= g.to).map((c) => {
                const on = selectedId === c.id
                return (
                  <li key={c.id}>
                    <button
                      type="button"
                      onClick={() => onSelect(c.id)}
                      aria-current={on ? 'true' : undefined}
                      className={`w-full text-left h-9 px-2.5 rounded-[var(--radius-md)] flex items-center gap-2.5 transition-colors duration-micro ${
                        on
                          ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                          : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <span
                        className={`w-6 text-right text-caption tabular-nums flex-shrink-0 ${on ? 'text-[var(--color-brand)] font-semibold' : 'text-[var(--text-tertiary)]'}`}
                        aria-hidden
                      >
                        {c.category}
                      </span>
                      <span className={`min-w-0 flex-1 truncate text-small ${on ? 'font-medium' : ''}`}>
                        {name(c.id)}
                      </span>
                      <span
                        className="text-caption tabular-nums text-[var(--text-quaternary)]"
                        aria-label={t('scope3.page.methodsCount', { count: c.methods.length })}
                      >
                        {c.methods.length}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>
        ))}
      </nav>
    </>
  )
}
