import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { buttonClass, type ButtonSize, type ButtonVariant } from './buttonStyles'

export interface ButtonLinkProps {
  /** In-app route (react-router). */
  to?: string
  /** Full-page or external URL (a download, the public report, another origin). */
  href?: string
  variant?: ButtonVariant
  size?: ButtonSize
  /** Leading icon (lucide, sized by the caller). */
  icon?: ReactNode
  fullWidth?: boolean
  /** Opens `href` in a new tab (rel=noreferrer). */
  newTab?: boolean
  children: ReactNode
  className?: string
  'data-testid'?: string
}

/**
 * ButtonLink — navigation drawn as a Button. Use it when the action opens
 * another page (a link for assistive tech and middle-click), Button when it
 * does something in place. Same variants and sizes as Button.
 */
export default function ButtonLink({
  to,
  href,
  variant = 'secondary',
  size = 'md',
  icon,
  fullWidth = false,
  newTab = false,
  children,
  className = '',
  'data-testid': testId,
}: ButtonLinkProps) {
  const cls = buttonClass({ variant, size, fullWidth, className })
  const body = (
    <>
      {icon && <span className="inline-flex flex-shrink-0">{icon}</span>}
      {children}
    </>
  )
  if (href !== undefined) {
    return (
      <a href={href} className={cls} data-testid={testId} {...(newTab ? { target: '_blank', rel: 'noreferrer' } : {})}>
        {body}
      </a>
    )
  }
  return (
    <Link to={to ?? '/'} className={cls} data-testid={testId}>
      {body}
    </Link>
  )
}
