import { forwardRef, type HTMLAttributes, type ReactNode } from 'react'

type Variant = 'paper' | 'muted' | 'outlined' | 'flat' | 'hero' | 'brand' | 'raised' | 'ink'

interface CardProps extends HTMLAttributes<HTMLDivElement> {
  variant?: Variant
  /** Interactive card: the border darkens on hover (pointer devices only). */
  hover?: boolean
  /** `sm`=12px, `md`=16px (default), `lg`=20px, `xl`=24px. Follows the 4pt grid. */
  padding?: 'none' | 'sm' | 'md' | 'lg' | 'xl'
}

const paddingMap: Record<NonNullable<CardProps['padding']>, string> = {
  none: '',
  sm: 'p-3',
  md: 'p-4',
  lg: 'p-5',
  xl: 'p-6',
}

const variantClass: Record<Variant, string> = {
  paper: 'surface-paper',
  raised: 'surface-raised',
  muted: 'surface-muted',
  outlined: 'surface-outlined',
  // `hero` and `brand` are retired looks; they render as paper and ink.
  hero: 'surface-paper',
  brand: 'surface-ink',
  ink: 'surface-ink',
  flat: '',
}

/**
 * Card — a flat bordered surface for ONE self-contained object (a report, a
 * queue, a connector). Hairline border, 10 px radius, `--shadow-card` (a 1 px lift in light, none in dark). Pages are
 * not made of cards and a card never sits inside a card: use <Section> for
 * page regions and `variant="flat"` (no chrome) for groups inside a card.
 *
 *   <Card padding="none">
 *     <CardHeader title="Awaiting review" description="Oldest first" actions={<Button size="sm">Open</Button>} />
 *     <CardBody>…</CardBody>
 *     <CardFooter>…</CardFooter>
 *   </Card>
 */
const Card = forwardRef<HTMLDivElement, CardProps>(
  ({ children, className = '', variant = 'paper', hover = false, padding = 'md', ...rest }, ref) => {
    const hoverClass = hover ? 'surface-interactive cursor-pointer' : ''
    return (
      <div ref={ref} className={`${variantClass[variant]} ${paddingMap[padding]} ${hoverClass} ${className}`} {...rest}>
        {children}
      </div>
    )
  },
)

Card.displayName = 'Card'
export default Card

export interface CardHeaderProps {
  title: ReactNode
  description?: ReactNode
  /** Small leading icon (16 px lucide). */
  icon?: ReactNode
  actions?: ReactNode
  /** Hairline under the header (default true). */
  divided?: boolean
  className?: string
}

/** Card header: 14/22 semibold title, one quiet line, actions right. */
export function CardHeader({ title, description, icon, actions, divided = true, className = '' }: CardHeaderProps) {
  return (
    <div
      className={`flex items-start justify-between gap-4 px-5 pt-4 ${divided ? 'pb-3.5 border-b border-[var(--border-subtle)]' : 'pb-0'} ${className}`}
    >
      <div className="flex min-w-0 items-start gap-2.5">
        {icon && (
          <span className="mt-0.5 flex-shrink-0 text-[var(--text-tertiary)] [&>svg]:h-4 [&>svg]:w-4">{icon}</span>
        )}
        <div className="min-w-0">
          <h3 className="type-h3 text-[var(--text-primary)]">{title}</h3>
          {description && <p className="mt-0.5 text-small text-[var(--text-tertiary)]">{description}</p>}
        </div>
      </div>
      {actions && <div className="flex flex-shrink-0 items-center gap-2">{actions}</div>}
    </div>
  )
}

export function CardBody({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`px-5 py-4 ${className}`}>{children}</div>
}

export function CardFooter({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={`flex items-center justify-between gap-3 border-t border-[var(--border-subtle)] px-5 py-3 text-small text-[var(--text-tertiary)] rounded-b-[inherit] ${className}`}
    >
      {children}
    </div>
  )
}
