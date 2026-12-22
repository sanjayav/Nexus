import { useTranslation } from 'react-i18next'
import { useIsDark } from './useIsDark'

/**
 * Brand assets — one place that knows the file names in /public/brand.
 * Replacing a file at the same path re-brands the app with no code change;
 * every logo is constrained by HEIGHT so any aspect ratio fits.
 *
 *   nexus-mark.svg                   Nexus symbol (square tile; works on any surface)
 *   aeiforo.png / aeiforo-dark.png   maker wordmark for light / dark surfaces
 *   smartesg.png / smartesg-dark.png partner wordmark for light / dark surfaces
 *   smartesg-full(-dark).png         partner wordmark with the Chinese legal name
 */
export const BRAND_ASSETS = {
  nexusMark: '/brand/nexus-mark.svg',
  aeiforo: { light: '/brand/aeiforo.png', dark: '/brand/aeiforo-dark.png' },
  smartesg: { light: '/brand/smartesg.png', dark: '/brand/smartesg-dark.png' },
  smartesgFull: { light: '/brand/smartesg-full.png', dark: '/brand/smartesg-full-dark.png' },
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

/** A partner/maker logo image, height-constrained, theme-aware. */
export function BrandLogo({
  which,
  height,
  surface = 'auto',
  className = '',
}: {
  which: 'aeiforo' | 'smartesg' | 'smartesgFull'
  height: number
  surface?: BrandSurface
  className?: string
}) {
  const { t } = useTranslation()
  const dark = useDarkSurface(surface)
  const src = BRAND_ASSETS[which][dark ? 'dark' : 'light']
  const alt = which === 'aeiforo' ? t('ui.brand.aeiforoAlt') : t('ui.brand.smartesgAlt')
  return (
    <img
      src={src}
      alt={alt}
      draggable={false}
      className={`nx-lockup-logo select-none ${className}`}
      style={{ height, width: 'auto' }}
    />
  )
}

/** Lockup scale: logo heights (px) and caption type per size. */
const LOCKUP_SIZES = {
  sm: { aeiforo: 14, smartesg: 15, smartesgFull: 24, wordmark: 'sm', caption: 'text-[11px] leading-4' },
  md: { aeiforo: 16, smartesg: 17, smartesgFull: 28, wordmark: 'md', caption: 'text-caption' },
  lg: { aeiforo: 22, smartesg: 23, smartesgFull: 40, wordmark: 'lg', caption: 'text-small' },
} as const

export type BrandLockupSize = keyof typeof LOCKUP_SIZES

export interface BrandLockupProps {
  /**
   * `compact` — one quiet line for dense chrome: "Powered by [Aeiforo] · [SmartESG]".
   * `full`    — auth pages, footers, public reports: Nexus wordmark, then
   *             "Powered by [Aeiforo]" and "In partnership with [SmartESG]".
   * `partners`— only the two credit lines (when the Nexus wordmark is already on screen).
   */
  variant?: 'compact' | 'full' | 'partners'
  /**
   * Logo heights: `sm` 14 px (default for `compact`), `md` 16 px (default),
   * `lg` 22 px (hero panels). Under zh the SmartESG artwork that carries
   * 司马致信息科技有限公司 is drawn taller so the legal name stays legible.
   */
  size?: BrandLockupSize
  surface?: BrandSurface
  /** Repaint logos in one neutral tone (dense chrome, print). */
  mono?: boolean
  /** Stack the credit lines (default for `full`) or keep them on one row. */
  stacked?: boolean
  className?: string
  'data-testid'?: string
}

/**
 * BrandLockup — "Nexus · powered by Aeiforo · in partnership with SmartESG".
 * Logos are <img>s read from BRAND_ASSETS with i18n alt text; the whole
 * lockup carries one accessible label. Under zh the `full` and `partners`
 * variants use the SmartESG artwork that includes 司马致信息科技有限公司.
 */
export default function BrandLockup({
  variant = 'full',
  size,
  surface = 'auto',
  mono = false,
  stacked,
  className = '',
  'data-testid': testId,
}: BrandLockupProps) {
  const { t, i18n } = useTranslation()
  const zh = i18n.language?.startsWith('zh')
  const dark = useDarkSurface(surface)
  const tone = mono ? 'mono' : 'auto'
  const dims = LOCKUP_SIZES[size ?? (variant === 'compact' ? 'sm' : 'md')]
  const caption = surface === 'auto' ? 'var(--text-tertiary)' : dark ? 'rgba(230,236,226,0.6)' : '#6A706C'

  if (variant === 'compact') {
    return (
      <div
        className={`nx-lockup flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 ${dims.caption} ${className}`}
        data-tone={tone}
        data-testid={testId}
        role="group"
        aria-label={t('ui.brand.lockupLabel')}
        style={{ color: caption }}
      >
        <span className="whitespace-nowrap">{t('ui.brand.poweredBy')}</span>
        <BrandLogo which="aeiforo" height={dims.aeiforo} surface={surface} />
        {/* The separator travels with the partner logo, so a wrap never leaves a dangling dot. */}
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
          <span aria-hidden className="opacity-60">
            ·
          </span>
          <BrandLogo which="smartesg" height={dims.smartesg} surface={surface} />
        </span>
      </div>
    )
  }

  const credits = (
    <div
      className={`flex ${(stacked ?? variant === 'full') ? 'flex-col items-start gap-2.5' : 'flex-wrap items-center gap-x-5 gap-y-2'}`}
    >
      <span className="inline-flex items-center gap-2">
        <span className={`whitespace-nowrap ${dims.caption}`} style={{ color: caption }}>
          {t('ui.brand.poweredBy')}
        </span>
        <BrandLogo which="aeiforo" height={dims.aeiforo} surface={surface} />
      </span>
      <span className="inline-flex items-center gap-2">
        <span className={`whitespace-nowrap ${dims.caption}`} style={{ color: caption }}>
          {t('ui.brand.partnership')}
        </span>
        <BrandLogo
          which={zh ? 'smartesgFull' : 'smartesg'}
          height={zh ? dims.smartesgFull : dims.smartesg}
          surface={surface}
        />
      </span>
    </div>
  )

  return (
    <div
      className={`nx-lockup ${className}`}
      data-tone={tone}
      data-testid={testId}
      role="group"
      aria-label={t('ui.brand.lockupLabel')}
    >
      {variant === 'full' && <NexusWordmark size={dims.wordmark} surface={surface} className="mb-4" />}
      {credits}
    </div>
  )
}
