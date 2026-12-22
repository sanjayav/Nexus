import { useTranslation } from 'react-i18next'

/**
 * Who issued this public page and how to check it. The maker and partner
 * credits sit in the PublicFrame footer, so this note carries no logos.
 */
export default function Colophon() {
  const { t } = useTranslation()
  return (
    <aside aria-label={t('reports.public.issuedWith')} className="border-t border-[var(--border-subtle)] pt-8">
      <p className="max-w-[60ch] text-caption text-[var(--text-tertiary)]">{t('reports.public.colophon')}</p>
    </aside>
  )
}
