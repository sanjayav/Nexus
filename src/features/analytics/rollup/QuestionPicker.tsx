import { useMemo, useState } from 'react'
import { ChevronRight, Search } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { NexusQuestionnaireItem } from '../../../lib/api/collection'
import { itemLabel } from '../../../lib/itemLabel'
import { EmptyState, Input, Select } from '../../../ui'
import { filterQuestions } from './model'

/** Search and pick the disclosure to consolidate. A select on phones, a list from lg. */
export default function QuestionPicker({
  questions,
  selected,
  withData,
  onSelect,
}: {
  questions: NexusQuestionnaireItem[]
  selected: string | null
  withData: ReadonlySet<string>
  onSelect: (id: string) => void
}) {
  const { t, i18n } = useTranslation()
  const [query, setQuery] = useState('')
  const shown = useMemo(() => filterQuestions(questions, query), [questions, query])

  return (
    <aside className="surface-paper overflow-hidden lg:sticky lg:top-4" aria-label={t('rollup.pickerAria')}>
      <div className="border-b border-[var(--border-subtle)] p-3">
        <Input
          type="search"
          size="sm"
          icon={<Search />}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label={t('rollup.searchPlaceholder')}
          placeholder={t('rollup.searchPlaceholder')}
        />
      </div>
      <div className="p-3 lg:hidden">
        <Select
          aria-label={t('rollup.pickerAria')}
          value={selected ?? ''}
          onChange={(e) => onSelect(e.target.value)}
          options={shown.map((q) => ({ value: q.id, label: `${q.gri_code} · ${itemLabel(q, i18n.language)}` }))}
        />
      </div>
      <ul className="hidden max-h-[560px] divide-y divide-[var(--border-subtle)] overflow-y-auto lg:block">
        {shown.map((q) => {
          const active = q.id === selected
          return (
            <li key={q.id}>
              <button
                type="button"
                onClick={() => onSelect(q.id)}
                aria-current={active ? 'true' : undefined}
                className="relative w-full px-4 py-3 text-left transition-colors duration-micro hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--color-brand)] aria-[current]:bg-[var(--color-brand-soft)]"
              >
                <span className="flex items-center gap-2">
                  <span className="text-caption font-semibold tabular-nums text-[var(--text-secondary)]">
                    {q.gri_code}
                  </span>
                  {withData.has(q.id) && (
                    <span
                      className="h-1.5 w-1.5 rounded-full bg-[var(--color-signal)]"
                      title={t('rollup.hasPlantData')}
                      aria-label={t('rollup.hasPlantData')}
                      role="img"
                    />
                  )}
                  {active && <ChevronRight className="ml-auto h-3.5 w-3.5 text-[var(--color-brand)]" aria-hidden />}
                </span>
                <span
                  className={`mt-0.5 line-clamp-2 block text-small ${active ? 'font-semibold text-[var(--text-primary)]' : 'text-[var(--text-secondary)]'}`}
                >
                  {itemLabel(q, i18n.language)}
                </span>
              </button>
            </li>
          )
        })}
        {shown.length === 0 && (
          <li>
            <EmptyState variant="filtered" density="compact" onClearFilters={() => setQuery('')} />
          </li>
        )}
      </ul>
    </aside>
  )
}
