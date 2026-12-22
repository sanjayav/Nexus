import type { ReactNode } from 'react'

/** The H1 (display face) + one-sentence lead at the top of every auth form. */
export default function AuthHeading({
  id,
  title,
  children,
  kicker,
}: {
  id?: string
  title: ReactNode
  children?: ReactNode
  kicker?: ReactNode
}) {
  return (
    <div>
      {kicker && <div className="mb-4">{kicker}</div>}
      <h1 id={id} className="type-h1 text-[var(--text-primary)]" style={{ textWrap: 'balance' }}>
        {title}
      </h1>
      {children && <p className="mt-2 text-small text-[var(--text-secondary)]">{children}</p>}
    </div>
  )
}
