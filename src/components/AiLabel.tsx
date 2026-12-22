import { useTranslation } from 'react-i18next'
import { Sparkles, Lock } from 'lucide-react'
import type { AiGeneratedLabel } from '../lib/api/ai'

/**
 * The one AI-content label (CAC 《人工智能生成合成内容标识办法》), used on
 * value entry, gap analysis, anomaly narratives and report drafts. Shows the
 * label text the API returned (`label`, or `meta.ai_label`) — never a
 * client-side paraphrase — and falls back to our own copy only when an
 * endpoint omits it. The tooltip names the model when the API reports it.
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
      className={`nx-pill max-w-full whitespace-nowrap ${className}`}
      data-tone="info"
      role="note"
      title={title}
      data-testid="ai-label"
    >
      <Sparkles className="h-3 w-3 flex-shrink-0" aria-hidden />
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
      className={`flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-secondary)] ${compact ? 'px-3 py-2' : 'px-3.5 py-3'}`}
    >
      <span className="mt-0.5 w-6 h-6 rounded-full bg-[var(--bg-tertiary)] text-[var(--text-secondary)] flex items-center justify-center flex-shrink-0">
        <Lock className="w-3 h-3" aria-hidden />
      </span>
      <div className="min-w-0">
        <div className="text-small font-semibold text-[var(--text-primary)]">{t('entry.ai.disabledTitle')}</div>
        <p className="text-caption text-[var(--text-secondary)] mt-0.5">{t('entry.ai.disabledBody')}</p>
      </div>
    </div>
  )
}
