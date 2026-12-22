import { useTranslation } from 'react-i18next'
import { SkeletonLines } from '../../../ui'

export interface Topic {
  key: string
  label: string
  codes: string[]
  items: number
}
export interface AssignedRow {
  name: string
  email: string
  unit: string
  n: number
  noDue: number
}

/** The framework's topics as a checklist; each topic expands to its indicators on assignment. */
export function TopicList({
  topics,
  picked,
  onToggle,
  loading,
}: {
  topics: Topic[]
  picked: Set<string>
  onToggle: (key: string) => void
  loading: boolean
}) {
  const { t } = useTranslation()
  if (loading) return <SkeletonLines lines={6} />
  return (
    <fieldset>
      <legend className="sr-only">{t('setup.assign.topics')}</legend>
      <ul className="max-h-[360px] divide-y divide-[var(--border-subtle)] overflow-auto rounded-[var(--radius-lg)] border border-[var(--border-subtle)]">
        {topics.map((tp) => {
          const on = picked.has(tp.key)
          return (
            <li key={tp.key}>
              <label
                className={`flex min-h-[40px] cursor-pointer items-center gap-2.5 px-3 py-2 transition-colors ${on ? 'bg-[var(--color-brand-soft)]' : 'hover:bg-[var(--bg-hover)]'}`}
              >
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-[var(--color-brand)]"
                  checked={on}
                  onChange={() => onToggle(tp.key)}
                />
                <span className="min-w-0 flex-1 truncate text-small text-[var(--text-primary)]">{tp.label}</span>
                <span className="text-caption tabular-nums text-[var(--text-tertiary)]">
                  {t('setup.assign.items', { count: tp.items })}
                </span>
              </label>
            </li>
          )
        })}
      </ul>
    </fieldset>
  )
}

/** Who already holds indicators, per person and unit. */
export function AssignedSoFar({ rows }: { rows: AssignedRow[] }) {
  const { t } = useTranslation()
  if (rows.length === 0) return null
  return (
    <section className="lg:col-span-2" aria-labelledby="assign-current">
      <h3 id="assign-current" className="type-h3 mb-2.5 text-[var(--text-primary)]">
        {t('setup.assign.current')}
      </h3>
      <ul className="divide-y divide-[var(--border-subtle)] rounded-[var(--radius-lg)] border border-[var(--border-subtle)]">
        {rows.map((r) => (
          <li
            key={`${r.email}|${r.unit}`}
            className="flex min-h-[44px] flex-wrap items-center gap-x-3 gap-y-0.5 px-3.5 py-2 text-small"
          >
            <span className="font-medium text-[var(--text-primary)]">{r.name}</span>
            <span className="text-[var(--text-tertiary)]">{r.unit}</span>
            <span className="flex-1" />
            <span className="tabular-nums text-[var(--text-secondary)]">{t('setup.assign.items', { count: r.n })}</span>
            {r.noDue > 0 && (
              <span className="text-caption text-[var(--status-warning)]">
                {t('setup.assign.noDue', { count: r.noDue })}
              </span>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
