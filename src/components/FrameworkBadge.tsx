import { BookMarked } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { frameworkVersion, useFramework } from '../lib/frameworks'

/**
 * Quiet chip naming the framework the page is working in (code + version).
 * Neutral on purpose: it labels context, it is not a status and not a link.
 */
export function FrameworkBadge({ size = 'sm' }: { size?: 'sm' | 'md' }) {
  const { active } = useFramework()
  const { i18n } = useTranslation()
  return (
    <span className="nx-pill" data-tone="neutral" data-size={size === 'sm' ? 'sm' : undefined}>
      <BookMarked className="h-3 w-3 text-[var(--text-tertiary)]" aria-hidden />
      <span className="font-medium text-[var(--text-primary)]">{active.code}</span>
      <span className="text-[var(--text-tertiary)]">{frameworkVersion(active, i18n.language)}</span>
    </span>
  )
}
