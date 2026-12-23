import { useTranslation } from 'react-i18next'
import { useIsDark } from './useIsDark'

/**
 * Brand assets. The Nexus symbol is a vector and is drawn at any size.
 *
 * The Aeiforo and SmartESG marks exist only as raster artwork
 * (/public/brand/*.png, 159 px and 338 px tall). Scaled down to caption size
 * they turn soft, so product chrome credits the two companies in type, the
 * way the sidebar does. Use the PNG files only at their native height or
 * larger (a cover page, a slide), never as a small inline logo.
 */
export const BRAND_ASSETS = {
  nexusMark: '/brand/nexus-mark.svg',
} as const

/** Which surface the lockup sits on. `auto` follows the colour mode; `dark` = ink panels in both modes. */
export type BrandSurface = 'auto' | 'light' | 'dark'

function useDarkSurface(surface: BrandSurface) {
  const isDark = useIsDark()
  return surface === 'dark' || (surface === 'auto' && isDark)
}

/** The Nexus symbol. */
export function NexusMark({ size = 24, className = '' }: { size?: number; className?: string }) {
  return (
    <img
      src={BRAND_ASSETS.nexusMark}
      alt=""
      aria-hidden
      width={size}
      height={size}
      draggable={false}
      className={`flex-shrink-0 select-none ${className}`}
      style={{ width: size, height: size }}
    />
  )
}

/** Nexus symbol + product name. */
export function NexusWordmark({
  size = 'md',
  surface = 'auto',
  className = '',
}: {
  size?: 'sm' | 'md' | 'lg'
  surface?: BrandSurface
  className?: string
}) {
  const { t } = useTranslation()
  const dark = useDarkSurface(surface)
  const dims =
    size === 'lg'
      ? { mark: 36, text: 'text-[26px]' }
      : size === 'sm'
        ? { mark: 22, text: 'text-[16px]' }
        : { mark: 28, text: 'text-[19px]' }
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <NexusMark size={dims.mark} />
      <span
        className={`${dims.text} font-semibold leading-none tracking-[-0.02em]`}
        style={{ color: surface === 'auto' ? 'var(--text-primary)' : dark ? '#F3F5F4' : '#121513' }}
      >
        {t('ui.brand.product')}
      </span>
    </span>
  )
}

/** Lockup scale: the Nexus wordmark size and the credit line's type per size. */
const LOCKUP_SIZES = {
  sm: { wordmark: 'sm', caption: 'text-micro leading-4' },
  md: { wordmark: 'md', caption: 'text-caption' },
  lg: { wordmark: 'lg', caption: 'text-small' },
} as const

export type BrandLockupSize = keyof typeof LOCKUP_SIZES

export interface BrandLockupProps {
  /**
   * `compact` — one quiet line for dense chrome: "Powered by Aeiforo · in partnership with SmartESG".
   * `full`    — auth pages, footers, public reports: Nexus wordmark, then the two credit lines.
   * `partners`— only the two credit lines (when the Nexus wordmark is already on screen).
   */
  variant?: 'compact' | 'full' | 'partners'
  /** Type size of the credits: `sm` (default for `compact`), `md` (default), `lg` (hero panels). */
  size?: BrandLockupSize
  surface?: BrandSurface
  /** Stack the credit lines (default for `full`) or keep them on one row. */
  stacked?: boolean
  className?: string
  'data-testid'?: string
}

/**
 * BrandLockup — "Nexus · powered by Aeiforo · in partnership with SmartESG".
 * The credits are set in type (see BRAND_ASSETS for why): a grey lead-in and
 * the company name one step darker. The whole lockup carries one accessible
 * label. Under zh the `full` and `partners` variants give SmartESG's legal
 * name, 司马致信息科技有限公司.
 */
export default function BrandLockup({
  variant = 'full',
  size,
  surface = 'auto',
  stacked,
  className = '',
  'data-testid': testId,
}: BrandLockupProps) {
  const { t } = useTranslation()
  const dark = useDarkSurface(surface)
  const dims = LOCKUP_SIZES[size ?? (variant === 'compact' ? 'sm' : 'md')]
  const caption = surface === 'auto' ? 'var(--text-tertiary)' : dark ? 'rgba(230,236,226,0.6)' : '#6A706C'
  const name = surface === 'auto' ? 'var(--text-secondary)' : dark ? '#F3F5F4' : '#121513'
  const credit = (lead: string, company: string) => (
    <span className="whitespace-nowrap" data-brand-credit>
      {lead}
      {/* A full-width colon (zh) already carries its own space. */}
      {lead.endsWith('：') ? '' : ' '}
      <span className="font-medium" style={{ color: name }}>
        {company}
      </span>
    </span>
  )

  if (variant === 'compact') {
    return (
      <div
        className={`flex min-w-0 flex-wrap items-baseline gap-x-1.5 gap-y-0.5 ${dims.caption} ${className}`}
        data-testid={testId}
        role="group"
        aria-label={t('ui.brand.lockupLabel')}
        style={{ color: caption }}
      >
        {credit(t('ui.brand.poweredBy'), t('ui.brand.aeiforo'))}
        {/* The separator travels with the second credit, so a wrap never leaves a dangling dot. */}
        <span className="inline-flex items-baseline gap-1.5 whitespace-nowrap">
          <span aria-hidden className="opacity-60">
            ·
          </span>
          {credit(t('ui.brand.partnershipShort'), t('ui.brand.smartesg'))}
        </span>
      </div>
    )
  }

  return (
    <div className={className} data-testid={testId} role="group" aria-label={t('ui.brand.lockupLabel')}>
      {variant === 'full' && <NexusWordmark size={dims.wordmark} surface={surface} className="mb-4" />}
      <div
        className={`flex ${dims.caption} ${(stacked ?? variant === 'full') ? 'flex-col items-start gap-1' : 'flex-wrap items-baseline gap-x-5 gap-y-1'}`}
        style={{ color: caption }}
      >
        {credit(t('ui.brand.poweredBy'), t('ui.brand.aeiforo'))}
        {credit(t('ui.brand.partnership'), t('ui.brand.smartesgLegal'))}
      </div>
    </div>
  )
}
