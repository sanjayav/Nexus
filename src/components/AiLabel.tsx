import { useTranslation } from 'react-i18next'
import { Lock } from 'lucide-react'
import type { AiGeneratedLabel } from '../lib/api/ai'

/**
 * The one AI-content label (CAC 《人工智能生成合成内容标识办法》), used on
 * value entry, gap analysis, anomaly narratives and report drafts. Shows the
 * label text the API returned (`label`, or `meta.ai_label`) — never a
 * client-side paraphrase — and falls back to our own copy only when an
 * endpoint omits it. The tooltip names the model when the API reports it.
 * Drawn as a quiet lapis caption (the kit's AI provenance colour): no icon.
 */
export function AiLabel({
  meta,
  label,
  className = '',
}: {
  meta?: AiGeneratedLabel | null
  /** Server-provided label text; wins over `meta.ai_label`. */
  label?: string | null
  className?: string
}) {
  const { t } = useTranslation()
  const text = label || meta?.ai_label || t('components.aiLabel.text')
  const detail = [meta?.ai_provider, meta?.ai_model].filter(Boolean).join(' · ')
  const title = detail ? `${t('components.aiLabel.title')} (${detail})` : t('components.aiLabel.title')
  return (
    <span
      className={`ai-mark-label inline-flex max-w-full whitespace-nowrap ${className}`}
      role="note"
      title={title}
      data-testid="ai-label"
    >
      <span className="truncate">{text}</span>
    </span>
  )
}

/** Clear, non-alarming state for orgs that switched AI off (403 `ai_disabled`). */
export function AiDisabledNotice({ compact = false }: { compact?: boolean }) {
  const { t } = useTranslation()
  return (
    <div
      role="status"
      data-testid="ai-disabled"
      className={`flex items-start gap-2.5 rounded-control bg-[var(--bg-secondary)] ${compact ? 'px-3 py-2' : 'px-3.5 py-3'}`}
    >
      <Lock className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-[var(--text-tertiary)]" aria-hidden />
      <div className="min-w-0">
        <div className="text-small font-medium text-[var(--text-primary)]">{t('entry.ai.disabledTitle')}</div>
        <p className="text-caption text-[var(--text-secondary)] mt-0.5">{t('entry.ai.disabledBody')}</p>
      </div>
    </div>
  )
}
