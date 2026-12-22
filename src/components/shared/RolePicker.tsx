import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { dataScopeOf, roleOrder, useRoleLabels } from '../../lib/roles'

export interface PickableRole {
  id: string
  slug: string
  name: string
  description: string
}

/**
 * Single-choice role list (radio semantics), grouped by what the role can
 * see: the whole organisation, or only the unit a person answers for. Each
 * option names the role and says in one line what it does.
 */
export default function RolePicker({
  legend,
  roles,
  value,
  onChange,
}: {
  /** Accessible name of the group (visually hidden). */
  legend: string
  roles: PickableRole[]
  value: string
  onChange: (id: string) => void
}) {
  const { t } = useTranslation()
  const { roleName, roleDescription } = useRoleLabels()
  const name = useId()
  const sorted = [...roles].sort((a, b) => roleOrder(a.slug) - roleOrder(b.slug))
  const groups = [
    {
      key: 'org',
      title: t('components.rolePicker.orgWide'),
      hint: t('components.rolePicker.orgWideHint'),
      roles: sorted.filter((r) => dataScopeOf(r.slug) === 'org'),
    },
    {
      key: 'entity',
      title: t('components.rolePicker.unitScoped'),
      hint: t('components.rolePicker.unitScopedHint'),
      roles: sorted.filter((r) => dataScopeOf(r.slug) === 'entity'),
    },
  ].filter((g) => g.roles.length > 0)

  return (
    <fieldset className="space-y-5">
      <legend className="sr-only">{legend}</legend>
      {groups.map((g) => (
        <div key={g.key} data-scope={g.key}>
          <p className="text-small font-medium text-[var(--text-primary)]">{g.title}</p>
          <p className="mb-2 text-caption text-[var(--text-tertiary)]">{g.hint}</p>
          <div className="divide-y divide-[var(--border-subtle)] overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border-default)]">
            {g.roles.map((r) => {
              const checked = value === r.id
              return (
                <label
                  key={r.id}
                  className={`flex cursor-pointer items-start gap-3 px-3.5 py-3 transition-colors has-[:focus-visible]:bg-[var(--bg-hover)] ${checked ? 'bg-[var(--color-brand-soft)]' : 'hover:bg-[var(--bg-hover)]'}`}
                >
                  <input
                    type="radio"
                    name={name}
                    value={r.id}
                    checked={checked}
                    onChange={() => onChange(r.id)}
                    className="mt-1 h-4 w-4 accent-[var(--color-brand)]"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block text-small font-medium text-[var(--text-primary)]">{roleName(r)}</span>
                    <span className="block text-caption text-[var(--text-secondary)]">{roleDescription(r)}</span>
                  </span>
                </label>
              )
            })}
          </div>
        </div>
      ))}
    </fieldset>
  )
}
