import { useRef, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import type { Scope3Method } from '../../../calculators/scope3'

/**
 * Method choice as a radio group, ordered by data quality (priority 1 =
 * supplier-specific data, the best). Arrow keys move between options.
 */
export default function MethodPicker({
  methods,
  value,
  onChange,
}: {
  methods: Scope3Method[]
  value: string | undefined
  onChange: (id: string) => void
}) {
  const { t } = useTranslation()
  const refs = useRef<Array<HTMLButtonElement | null>>([])
  const ordered = methods.slice().sort((a, b) => a.priority - b.priority)

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const keys = ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp']
    if (!keys.includes(e.key)) return
    e.preventDefault()
    const i = ordered.findIndex((m) => m.id === value)
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1
    const next = ordered[(i + step + ordered.length) % ordered.length]
    onChange(next.id)
    refs.current[ordered.indexOf(next)]?.focus()
  }

  return (
    <fieldset>
      <legend className="text-small font-medium text-[var(--text-primary)]">{t('scope3.page.method')}</legend>
      <p className="text-caption text-[var(--text-tertiary)] mt-0.5">{t('scope3.page.methodHint')}</p>
      <div
        role="radiogroup"
        aria-label={t('scope3.page.method')}
        onKeyDown={onKeyDown}
        className="mt-2.5 grid gap-2 sm:grid-cols-2 2xl:grid-cols-3"
      >
        {ordered.map((m, i) => {
          const on = m.id === value
          return (
            <button
              key={m.id}
              ref={(el) => {
                refs.current[i] = el
              }}
              type="button"
              role="radio"
              aria-checked={on}
              tabIndex={on ? 0 : -1}
              onClick={() => onChange(m.id)}
              className={`text-left rounded-[var(--radius-md)] border px-3.5 py-2.5 min-h-[52px] transition-[border-color,background-color,box-shadow] duration-micro ${
                on
                  ? 'border-[var(--color-brand-line)] bg-[var(--color-brand-soft)] shadow-[inset_0_0_0_1px_var(--color-brand-line)]'
                  : 'border-[var(--border-default)] bg-[var(--bg-primary)] hover:border-[var(--border-strong)]'
              }`}
            >
              <span className="flex items-center gap-2">
                <span
                  aria-hidden
                  className={`w-3.5 h-3.5 rounded-full border flex-shrink-0 grid place-items-center ${on ? 'border-[var(--color-brand)]' : 'border-[var(--border-strong)]'}`}
                >
                  {on && <span className="w-1.5 h-1.5 rounded-full bg-[var(--color-brand)]" />}
                </span>
                <span className="text-small font-medium text-[var(--text-primary)]">{m.name}</span>
              </span>
              <span className="block mt-0.5 pl-[22px] text-caption text-[var(--text-tertiary)]">
                {m.priority === 1 ? t('scope3.page.bestQuality') : t('scope3.method.rank', { n: m.priority })}
              </span>
            </button>
          )
        })}
      </div>
    </fieldset>
  )
}
