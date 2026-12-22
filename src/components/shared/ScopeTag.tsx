import type { ReactNode } from 'react'

/**
 * A machine identifier — a permission scope, an API name, a field key —
 * shown verbatim in monospace. Never translated.
 */
export default function ScopeTag({ children, title }: { children: ReactNode; title?: string }) {
  return (
    <span
      title={title}
      className="inline-flex h-5 items-center whitespace-nowrap rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-1.5 font-mono text-caption text-[var(--text-secondary)]"
    >
      {children}
    </span>
  )
}
