import { useTranslation } from 'react-i18next'

/** The three things to know before picking a value set. */
export default function GwpReference() {
  const { t } = useTranslation()
  return (
    <dl className="grid gap-x-10 gap-y-6 md:grid-cols-3">
      {(['horizon', 'ar', 'kigali'] as const).map((id) => (
        <div key={id}>
          <dt className="type-h3 text-[var(--text-primary)]">{t(`gwp.reference.${id}Title`)}</dt>
          <dd className="mt-1.5 max-w-[65ch] text-small text-[var(--text-secondary)]">
            {t(`gwp.reference.${id}Desc`)}
          </dd>
        </div>
      ))}
    </dl>
  )
}
