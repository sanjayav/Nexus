import type { ReactNode } from 'react'

/**
 * Kbd — a keyboard key or chord. `mod` prefixes the platform modifier
 * (⌘ on Apple platforms, Ctrl elsewhere): <Kbd mod>K</Kbd> → ⌘K / Ctrl K.
 */
export default function Kbd({
  children,
  mod = false,
  className = '',
}: {
  children?: ReactNode
  mod?: boolean
  className?: string
}) {
  const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)
  return (
    <kbd className={`kbd gap-0.5 ${className}`}>
      {mod && <span>{isMac ? '⌘' : 'Ctrl'}</span>}
      {children != null && <span>{children}</span>}
    </kbd>
  )
}
