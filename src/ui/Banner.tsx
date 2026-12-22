import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, CheckCircle2, Info, Sparkles, X, XCircle } from 'lucide-react'

export type BannerTone = 'info' | 'warning' | 'danger' | 'success' | 'brand' | 'neutral'

export interface BannerProps {
  tone?: BannerTone
  /** Bold lead (one short phrase). */
  title?: ReactNode
  children?: ReactNode
  /** Primary action (a Button, link or both), placed at the end. */
  action?: ReactNode
  /** Shows a dismiss × with this handler. */
  onDismiss?: () => void
  /** Replace the tone icon; `false` hides it. */
  icon?: ReactNode | false
  /**
   * `inline` (default) — rounded callout inside page content.
   * `shell` — full-width strip for the ShellBanner slot (no radius, hairline bottom).
   */
  variant?: 'inline' | 'shell'
  /**
   * Announce the banner to screen readers when it appears. Off by default for
   * info / success / brand / neutral (a banner rendered with the page is read
   * in document order); on by default for warning / danger. Pass `true` for a
   * banner that appears in response to an action (e.g. "Signed out everywhere").
   */
  live?: boolean
  className?: string
}

const TONE: Record<BannerTone, { box: string; icon: string; Icon: typeof Info }> = {
  info: {
    box: 'bg-[var(--status-info-soft)] border-[var(--status-info-line)]',
    icon: 'text-[var(--status-info)]',
    Icon: Info,
  },
  warning: {
    box: 'bg-[var(--status-warning-soft)] border-[var(--status-warning-line)]',
    icon: 'text-[var(--status-warning)]',
    Icon: AlertTriangle,
  },
  danger: {
    box: 'bg-[var(--status-danger-soft)] border-[var(--status-danger-line)]',
    icon: 'text-[var(--status-danger)]',
    Icon: XCircle,
  },
  success: {
    box: 'bg-[var(--status-success-soft)] border-[var(--status-success-line)]',
    icon: 'text-[var(--status-success)]',
    Icon: CheckCircle2,
  },
  brand: {
    box: 'bg-[var(--color-brand-soft)] border-[var(--color-brand-line)]',
    icon: 'text-[var(--color-brand)]',
    Icon: Sparkles,
  },
  neutral: {
    box: 'bg-[var(--bg-secondary)] border-[var(--border-default)]',
    icon: 'text-[var(--text-tertiary)]',
    Icon: Info,
  },
}

/**
 * Banner — a one-line message with an optional action. Text stays in the
 * neutral ink (readable in every tone); only the icon and tint carry the
 * tone. Live announcement is opt-in (`live`): warning/danger default to
 * `role="alert"`, the calm tones to no live region (`live` → `role="status"`).
 *
 *   <Banner tone="warning" title="Read-only" action={<Button size="sm">Request full platform</Button>}>
 *     Your free trial has ended. Your data is safe.
 *   </Banner>
 */
export default function Banner({
  tone = 'info',
  title,
  children,
  action,
  onDismiss,
  icon,
  variant = 'inline',
  live,
  className = '',
}: BannerProps) {
  const { t } = useTranslation()
  const meta = TONE[tone]
  const Icon = meta.Icon
  const shell = variant === 'shell'
  return (
    <div
      role={
        (live ?? (tone === 'warning' || tone === 'danger'))
          ? tone === 'warning' || tone === 'danger'
            ? 'alert'
            : 'status'
          : undefined
      }
      data-tone={tone}
      className={[
        'flex items-center gap-3 border text-small text-[var(--text-primary)]',
        shell ? 'min-h-[40px] border-x-0 border-t-0 px-4 py-2 sm:px-6' : 'rounded-[var(--radius-lg)] px-3.5 py-2.5',
        meta.box,
        className,
      ].join(' ')}
    >
      {icon !== false && (
        <span className={`flex-shrink-0 ${meta.icon} [&>svg]:h-4 [&>svg]:w-4`} aria-hidden>
          {icon ?? <Icon />}
        </span>
      )}
      <div className="min-w-0 flex-1 leading-5">
        {title && <span className="font-semibold">{title}</span>}
        {title && children && (
          <span className="mx-1.5 text-[var(--text-quaternary)]" aria-hidden>
            ·
          </span>
        )}
        {children && <span className="text-[var(--text-secondary)]">{children}</span>}
      </div>
      {action && <div className="flex flex-shrink-0 items-center gap-2">{action}</div>}
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label={t('common.close')}
          className="-mr-1 inline-flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-tertiary)] transition-colors hover:bg-black/5 hover:text-[var(--text-primary)] dark:hover:bg-white/10"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  )
}
