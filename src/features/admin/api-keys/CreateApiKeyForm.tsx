import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { Check } from 'lucide-react'
import { Field, Select, controlClass } from '../../../ui'

/** Expiry choices; '' = never expires. Long-lived keys are allowed but never the default. */
const EXPIRY_CHOICES = ['', '30', '90', '180', '365'] as const

export interface CreateKeyDraft {
  name: string
  scopes: Set<string>
  expiresInDays: string
}

/**
 * The fields of the "Generate API key" sheet: a recognisable name, the
 * scopes in plain words (the identifier stays visible for developers), and
 * an expiry.
 */
export default function CreateApiKeyForm({
  draft,
  nameInvalid,
  scopes,
  onChange,
}: {
  draft: CreateKeyDraft
  nameInvalid: boolean
  scopes: string[]
  onChange: (next: CreateKeyDraft) => void
}) {
  const { t } = useTranslation()
  const nameRef = useRef<HTMLInputElement>(null)
  // The sheet focuses its primary button on open; move focus to the first field just after.
  useEffect(() => {
    let inner = 0
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => nameRef.current?.focus())
    })
    return () => {
      cancelAnimationFrame(outer)
      cancelAnimationFrame(inner)
    }
  }, [])

  const toggle = (scope: string) => {
    const next = new Set(draft.scopes)
    if (next.has(scope)) next.delete(scope)
    else next.add(scope)
    onChange({ ...draft, scopes: next })
  }

  return (
    <div className="space-y-5">
      <Field label={t('apiKeys.modal.name')} hint={t('apiKeys.modal.nameHint')} required>
        <input
          ref={nameRef}
          type="text"
          value={draft.name}
          onChange={(e) => onChange({ ...draft, name: e.target.value })}
          placeholder={t('apiKeys.modal.namePlaceholder')}
          aria-invalid={nameInvalid || undefined}
          className={controlClass({ invalid: nameInvalid })}
        />
      </Field>

      <fieldset>
        <legend className="text-small font-medium text-[var(--text-primary)]">{t('apiKeys.modal.scopes')}</legend>
        <p className="mb-2.5 mt-0.5 text-caption text-[var(--text-tertiary)]">{t('apiKeys.modal.scopesHint')}</p>
        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
          {scopes.map((scope) => {
            const on = draft.scopes.has(scope)
            const purpose = t(`apiKeys.scopes.${scope.replace('.', '_')}`, { defaultValue: '' })
            return (
              <label
                key={scope}
                className={`flex cursor-pointer items-start gap-2.5 rounded-[var(--radius-md)] border px-3 py-2.5 transition-colors duration-micro ease-out has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[var(--color-brand)] ${
                  on
                    ? 'border-[var(--color-brand-line)] bg-[var(--color-brand-soft)]'
                    : 'border-[var(--border-default)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)]'
                }`}
              >
                <input type="checkbox" checked={on} onChange={() => toggle(scope)} className="peer sr-only" />
                <span
                  aria-hidden
                  className={`mt-0.5 flex h-4 w-4 flex-shrink-0 items-center justify-center rounded-[var(--radius-xs)] border transition-colors ${
                    on
                      ? 'border-transparent bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)]'
                      : 'border-[var(--border-strong)] bg-[var(--bg-primary)]'
                  }`}
                >
                  {on && <Check className="h-3 w-3" strokeWidth={3} />}
                </span>
                <span className="min-w-0">
                  <span className="block font-mono text-small text-[var(--text-primary)]">{scope}</span>
                  {purpose && <span className="block text-caption text-[var(--text-secondary)]">{purpose}</span>}
                </span>
              </label>
            )
          })}
        </div>
      </fieldset>

      <Select
        label={t('apiKeys.modal.expiresIn')}
        hint={t('apiKeys.modal.expiresHint')}
        value={draft.expiresInDays}
        onChange={(e) => onChange({ ...draft, expiresInDays: e.target.value })}
        className="sm:max-w-[280px]"
        options={EXPIRY_CHOICES.map((d) => ({
          value: d,
          label: d ? t('apiKeys.modal.expiryDays', { count: Number(d) }) : t('apiKeys.modal.noExpiry'),
        }))}
      />
    </div>
  )
}
