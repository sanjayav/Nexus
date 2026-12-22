import { useState } from 'react'

export interface AvatarProps {
  name?: string | null
  src?: string | null
  size?: 'xs' | 'sm' | 'md' | 'lg'
  /** `circle` for people, `square` for organisations. */
  shape?: 'circle' | 'square'
  className?: string
}

const SIZE: Record<NonNullable<AvatarProps['size']>, string> = {
  xs: 'h-5 w-5 text-[10px]',
  sm: 'h-6 w-6 text-[11px]',
  md: 'h-8 w-8 text-caption',
  lg: 'h-10 w-10 text-small',
}

/** Muted, theme-safe tints; picked deterministically from the name. */
const TINTS = [
  'bg-[#E7F0E1] text-[#2F5F18] dark:bg-[#22301B] dark:text-[#B5DE93]',
  'bg-[#E4EEF7] text-[#1F4E7A] dark:bg-[#1B2733] dark:text-[#A9C8EA]',
  'bg-[#F3EBDD] text-[#7A4B12] dark:bg-[#30271A] dark:text-[#E8C690]',
  'bg-[#EDE8F6] text-[#4B3A8A] dark:bg-[#26213A] dark:text-[#C7B9F2]',
  'bg-[#E3F1EF] text-[#16615A] dark:bg-[#1A2E2B] dark:text-[#9BD9D0]',
  'bg-[#F4E6EA] text-[#7E2A44] dark:bg-[#33202A] dark:text-[#EDB2C4]',
]

/** Initials: first letter of first + last word (Latin), or the first Han character. */
export function initialsOf(name?: string | null): string {
  const n = (name ?? '').trim()
  if (!n) return '?'
  if (/^[\u3400-\u9fff]/.test(n)) return n.slice(0, 1)
  const parts = n.split(/\s+/).filter(Boolean)
  const first = parts[0]?.[0] ?? ''
  const last = parts.length > 1 ? parts[parts.length - 1][0] : ''
  return (first + last).toUpperCase()
}

function hash(s: string) {
  let h = 0
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0
  return Math.abs(h)
}

/** Avatar — photo when available, otherwise initials on a quiet tint. */
export default function Avatar({ name, src, size = 'md', shape = 'circle', className = '' }: AvatarProps) {
  const [broken, setBroken] = useState(false)
  const radius = shape === 'circle' ? 'rounded-full' : 'rounded-[var(--radius-sm)]'
  const base = `relative inline-flex flex-shrink-0 select-none items-center justify-center overflow-hidden font-semibold ring-1 ring-inset ring-black/5 dark:ring-white/10 ${SIZE[size]} ${radius} ${className}`
  if (src && !broken) {
    return <img src={src} alt={name ?? ''} onError={() => setBroken(true)} className={`${base} object-cover`} />
  }
  return (
    <span
      className={`${base} ${TINTS[hash(name ?? '') % TINTS.length]}`}
      aria-hidden={name ? undefined : true}
      title={name ?? undefined}
    >
      {initialsOf(name)}
    </span>
  )
}
